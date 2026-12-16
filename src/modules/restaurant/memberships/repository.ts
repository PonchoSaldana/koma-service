import { PoolClient } from 'pg';
import bcrypt from 'bcryptjs';
import { assertTenantContext } from '../../../shared/db/connection';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../shared/errors';

export type WorkerRole = 'restaurant_admin' | 'waiter' | 'kitchen';

export interface WorkerMembership {
  membership_id: string;
  restaurant_id: string;
  user_id: string;
  email: string;
  username: string | null;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: Date;
}

async function requireCtx(client: PoolClient): Promise<string> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }
  return ctx;
}

export async function listWorkers(client: PoolClient): Promise<WorkerMembership[]> {
  const ctx = await requireCtx(client);
  const res = await client.query(
    `SELECT
       m.id AS membership_id,
       m.restaurant_id,
       m.user_id,
       u.email,
       u.username,
       u.full_name,
       r.name AS role,
       m.is_active,
       m.created_at
     FROM restaurant_memberships m
     JOIN users u ON u.id = m.user_id
     JOIN roles r ON r.id = m.role_id
     WHERE m.restaurant_id = $1
     ORDER BY m.created_at ASC`,
    [ctx]
  );
  return res.rows;
}

export async function inviteWorker(
  client: PoolClient,
  input: {
    email?: string;
    username?: string;
    full_name: string;
    password: string;
    role: WorkerRole;
    invited_by: string;
  }
): Promise<WorkerMembership> {
  const ctx = await requireCtx(client);

  const rawUsername = input.username?.trim().toLowerCase() || null;
  const rawEmail = input.email?.trim().toLowerCase() || null;

  if (!rawUsername && !rawEmail) {
    throw new ValidationError('Debes indicar un usuario o correo electrónico');
  }

  // Verificar límite del plan (max_workers, HU-7.1)
  const limitRes = await client.query(
    `SELECT p.max_workers,
            (SELECT COUNT(*) FROM restaurant_memberships m WHERE m.restaurant_id = $1 AND m.is_active = TRUE)::int AS current_workers
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = $1
     LIMIT 1`,
    [ctx]
  );

  if (limitRes.rows.length > 0 && limitRes.rows[0].max_workers !== null) {
    const { max_workers, current_workers } = limitRes.rows[0];
    if (current_workers >= max_workers) {
      throw new ForbiddenError(`Límite de trabajadores del plan alcanzado (${max_workers})`);
    }
  }

  const roleRes = await client.query(
    `SELECT id, name FROM roles WHERE name = $1 AND scope = 'restaurant' LIMIT 1`,
    [input.role]
  );
  if (roleRes.rows.length === 0) {
    throw new ValidationError('Rol de trabajador inválido');
  }
  const roleId = roleRes.rows[0].id;

  if (rawUsername) {
    const usernameCheck = await client.query(
      `SELECT id FROM users WHERE LOWER(username) = $1 LIMIT 1`,
      [rawUsername]
    );
    if (usernameCheck.rows.length > 0) {
      throw new ConflictError(`El usuario '${rawUsername}' ya está en uso`);
    }
  }

  const emailToUse = rawEmail || `${rawUsername}.${ctx.slice(0, 8)}@empleado.koma.local`;

  let userId: string;
  const userRes = await client.query(
    `SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [emailToUse]
  );

  if (userRes.rows.length > 0) {
    userId = userRes.rows[0].id;
  } else {
    const rounds = Math.max(parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10), 12);
    const hash = await bcrypt.hash(input.password, rounds);
    const newUser = await client.query(
      `INSERT INTO users (email, username, password_hash, full_name, email_verified_at)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING id`,
      [emailToUse, rawUsername, hash, input.full_name.trim()]
    );
    userId = newUser.rows[0].id;
  }

  const existingMembership = await client.query(
    `SELECT id FROM restaurant_memberships WHERE restaurant_id = $1 AND user_id = $2`,
    [ctx, userId]
  );
  if (existingMembership.rows.length > 0) {
    throw new ConflictError('El usuario ya pertenece a este restaurante');
  }

  const memRes = await client.query(
    `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id, is_active)
     VALUES ($1, $2, $3, TRUE)
     RETURNING id, created_at`,
    [ctx, userId, roleId]
  );

  await client.query(
    `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, new_values)
     VALUES ($1, $2, 'worker_invited', 'restaurant_membership', $3, $4)`,
    [
      ctx,
      input.invited_by,
      memRes.rows[0].id,
      JSON.stringify({ email: emailToUse, username: rawUsername, role: input.role }),
    ]
  );

  const workers = await listWorkers(client);
  return workers.find((w) => w.membership_id === memRes.rows[0].id)!;
}

export async function updateWorkerMembership(
  client: PoolClient,
  membershipId: string,
  updates: { role?: WorkerRole; is_active?: boolean; updated_by: string }
): Promise<WorkerMembership> {
  const ctx = await requireCtx(client);

  const existing = await client.query(
    `SELECT id, role_id, is_active FROM restaurant_memberships WHERE id = $1 AND restaurant_id = $2`,
    [membershipId, ctx]
  );
  if (existing.rows.length === 0) {
    throw new NotFoundError('Membresía de trabajador no encontrada');
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (updates.role !== undefined) {
    const roleRes = await client.query(
      `SELECT id FROM roles WHERE name = $1 AND scope = 'restaurant' LIMIT 1`,
      [updates.role]
    );
    if (roleRes.rows.length === 0) {
      throw new ValidationError('Rol inválido');
    }
    setClauses.push(`role_id = $${idx++}`);
    values.push(roleRes.rows[0].id);
  }

  if (updates.is_active !== undefined) {
    setClauses.push(`is_active = $${idx++}`);
    values.push(updates.is_active);
  }

  if (setClauses.length > 0) {
    setClauses.push('updated_at = NOW()');
    values.push(membershipId, ctx);
    await client.query(
      `UPDATE restaurant_memberships
       SET ${setClauses.join(', ')}
       WHERE id = $${idx} AND restaurant_id = $${idx + 1}`,
      values
    );

    await client.query(
      `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, new_values)
       VALUES ($1, $2, 'worker_updated', 'restaurant_membership', $3, $4)`,
      [ctx, updates.updated_by, membershipId, JSON.stringify({ role: updates.role, is_active: updates.is_active })]
    );
  }

  const workers = await listWorkers(client);
  return workers.find((w) => w.membership_id === membershipId)!;
}
