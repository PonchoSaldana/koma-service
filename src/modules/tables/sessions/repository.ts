import { PoolClient } from 'pg';
import { assertTenantContext } from '../../../shared/db/connection';
import { NotFoundError, ConflictError } from '../../../shared/errors';
import { revokeParticipantsBySession } from '../participants/repository';

export interface TableSession {
  id: string;
  restaurant_id: string;
  table_id: string;
  qr_token_id: string | null;
  device_fingerprint: string | null;
  opened_at: Date;
  closed_at: Date | null;
  status: string;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  total_amount: number;
  amount_paid: number;
  amount_pending: number;
  closed_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface OpenSessionInput {
  table_id: string;
  qr_token_id?: string;
  device_fingerprint?: string;
}

export interface CloseSessionInput {
  closed_by: string;
}

export async function getActiveSessionByTable(
  client: PoolClient,
  tableId: string
): Promise<TableSession | null> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, qr_token_id, device_fingerprint, opened_at, closed_at,
            status, subtotal, tax_total, discount_total, total_amount, amount_paid, amount_pending,
            closed_by, created_at, updated_at
     FROM table_sessions
     WHERE table_id = $1 AND restaurant_id = $2 AND status = 'open'
     ORDER BY opened_at DESC
     LIMIT 1`,
    [tableId, ctx]
  );

  return result.rows.length > 0 ? result.rows[0] : null;
}

export async function openSession(
  client: PoolClient,
  input: OpenSessionInput
): Promise<TableSession> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  // Verificar que la mesa existe y pertenece al restaurante
  const tableResult = await client.query(
    `SELECT id, status FROM tables WHERE id = $1 AND restaurant_id = $2`,
    [input.table_id, ctx]
  );
  if (tableResult.rows.length === 0) {
    throw new NotFoundError('Mesa no encontrada');
  }
  if (tableResult.rows[0].status !== 'active') {
    throw new ConflictError('La mesa no está activa');
  }

  // Reutilizar sesión abierta si ya existe (D13)
  const existing = await getActiveSessionByTable(client, input.table_id);
  if (existing) {
    return existing;
  }

  // Validar qr_token_id si se proporciona
  if (input.qr_token_id) {
    const qrResult = await client.query(
      `SELECT id FROM table_qr_tokens WHERE id = $1 AND table_id = $2 AND restaurant_id = $3 AND active = TRUE`,
      [input.qr_token_id, input.table_id, ctx]
    );
    if (qrResult.rows.length === 0) {
      throw new NotFoundError('Token QR no válido para esta mesa');
    }
  }

  const result = await client.query(
    `INSERT INTO table_sessions (restaurant_id, table_id, qr_token_id, device_fingerprint, status)
     VALUES ($1, $2, $3, $4, 'open')
     RETURNING id, restaurant_id, table_id, qr_token_id, device_fingerprint, opened_at, closed_at,
              status, subtotal, tax_total, discount_total, total_amount, amount_paid, amount_pending,
              closed_by, created_at, updated_at`,
    [ctx, input.table_id, input.qr_token_id || null, input.device_fingerprint || null]
  );

  // Vincular la sesión como current_session_id en la mesa
  await client.query(
    `UPDATE tables SET current_session_id = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3`,
    [result.rows[0].id, input.table_id, ctx]
  );

  return result.rows[0];
}

export async function getSessionById(client: PoolClient, id: string): Promise<TableSession> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, qr_token_id, device_fingerprint, opened_at, closed_at,
            status, subtotal, tax_total, discount_total, total_amount, amount_paid, amount_pending,
            closed_by, created_at, updated_at
     FROM table_sessions
     WHERE id = $1 AND restaurant_id = $2`,
    [id, ctx]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Sesión no encontrada');
  }

  return result.rows[0];
}

export async function closeSession(
  client: PoolClient,
  id: string,
  input: CloseSessionInput
): Promise<TableSession> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const session = await getSessionById(client, id);

  if (session.status === 'closed') {
    throw new ConflictError('La sesión ya está cerrada');
  }

  // Regla D13: no se puede cerrar la sesión si existe saldo pendiente
  if (Number(session.amount_pending) > 0) {
    throw new ConflictError('No se puede cerrar la sesión mientras exista saldo pendiente');
  }

  const result = await client.query(
    `UPDATE table_sessions
     SET status = 'closed', closed_at = NOW(), closed_by = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, restaurant_id, table_id, qr_token_id, device_fingerprint, opened_at, closed_at,
              status, subtotal, tax_total, discount_total, total_amount, amount_paid, amount_pending,
              closed_by, created_at, updated_at`,
    [input.closed_by, id, ctx]
  );

  // Revocar participantes activos de la sesión cerrada (el QR permanente sigue activo, D13)
  await revokeParticipantsBySession(client, id);

  // Liberar la mesa (quitar current_session_id si apunta a esta sesión)
  await client.query(
    `UPDATE tables SET current_session_id = NULL, updated_at = NOW()
     WHERE current_session_id = $1 AND restaurant_id = $2`,
    [id, ctx]
  );

  return result.rows[0];
}

export async function listSessions(client: PoolClient): Promise<TableSession[]> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, qr_token_id, device_fingerprint, opened_at, closed_at,
            status, subtotal, tax_total, discount_total, total_amount, amount_paid, amount_pending,
            closed_by, created_at, updated_at
     FROM table_sessions
     WHERE restaurant_id = $1
     ORDER BY opened_at DESC`,
    [ctx]
  );
  return result.rows;
}

export async function updateSessionTotals(
  client: PoolClient,
  sessionId: string,
  totals: {
    subtotal?: number;
    tax_total?: number;
    discount_total?: number;
    total_amount?: number;
    amount_paid?: number;
    amount_pending?: number;
  }
): Promise<void> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (totals.subtotal !== undefined) {
    setClauses.push(`subtotal = $${paramIndex++}`);
    values.push(totals.subtotal);
  }
  if (totals.tax_total !== undefined) {
    setClauses.push(`tax_total = $${paramIndex++}`);
    values.push(totals.tax_total);
  }
  if (totals.discount_total !== undefined) {
    setClauses.push(`discount_total = $${paramIndex++}`);
    values.push(totals.discount_total);
  }
  if (totals.total_amount !== undefined) {
    setClauses.push(`total_amount = $${paramIndex++}`);
    values.push(totals.total_amount);
  }
  if (totals.amount_paid !== undefined) {
    setClauses.push(`amount_paid = $${paramIndex++}`);
    values.push(totals.amount_paid);
  }
  if (totals.amount_pending !== undefined) {
    setClauses.push(`amount_pending = $${paramIndex++}`);
    values.push(totals.amount_pending);
  }

  if (setClauses.length === 0) {
    return;
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(sessionId, ctx);

  await client.query(
    `UPDATE table_sessions
     SET ${setClauses.join(', ')}
     WHERE id = $${paramIndex} AND restaurant_id = $${paramIndex + 1}`,
    values
  );
}

export default {
  getActiveSessionByTable,
  openSession,
  getSessionById,
  closeSession,
  listSessions,
  updateSessionTotals,
};
