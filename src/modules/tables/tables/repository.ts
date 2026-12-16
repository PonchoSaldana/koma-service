import { PoolClient } from 'pg';
import { withTenantContext, assertTenantContext, withTransaction } from '../../../shared/db/connection';
import { runWithRestaurant } from '../../../shared/middleware/tenant-middleware';
import { NotFoundError, ValidationError, ConflictError, ForbiddenError } from '../../../shared/errors';

export interface Table {
  id: string;
  restaurant_id: string;
  name: string;
  code: string;
  capacity: number;
  status: string;
  current_session_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CreateTableInput {
  name: string;
  code: string;
  capacity?: number;
  status?: string;
}

export interface UpdateTableInput {
  name?: string;
  code?: string;
  capacity?: number;
  status?: string;
}

// --- Métodos internos que requieren un PoolClient con contexto de tenant ya establecido ---

async function getTableByIdClient(client: PoolClient, id: string): Promise<Table> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, name, code, capacity, status, current_session_id, created_at, updated_at
     FROM tables
     WHERE id = $1 AND restaurant_id = $2`,
    [id, ctx]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Mesa no encontrada');
  }

  return result.rows[0];
}

async function getTableByCodeClient(client: PoolClient, code: string): Promise<Table> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, name, code, capacity, status, current_session_id, created_at, updated_at
     FROM tables
     WHERE code = $1 AND restaurant_id = $2`,
    [code, ctx]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Mesa no encontrada');
  }

  return result.rows[0];
}

async function listTablesClient(client: PoolClient): Promise<Table[]> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, name, code, capacity, status, current_session_id, created_at, updated_at
     FROM tables
     WHERE restaurant_id = $1 AND status <> 'inactive'
     ORDER BY name`,
    [ctx]
  );
  return result.rows;
}

async function updateTableClient(
  client: PoolClient,
  id: string,
  updates: UpdateTableInput
): Promise<Table> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (updates.name !== undefined) {
    setClauses.push(`name = $${paramIndex++}`);
    values.push(updates.name);
  }
  if (updates.code !== undefined) {
    setClauses.push(`code = $${paramIndex++}`);
    values.push(updates.code);
  }
  if (updates.capacity !== undefined) {
    setClauses.push(`capacity = $${paramIndex++}`);
    values.push(updates.capacity);
  }
  if (updates.status !== undefined) {
    setClauses.push(`status = $${paramIndex++}`);
    values.push(updates.status);
  }

  if (setClauses.length === 0) {
    throw new Error('No hay campos para actualizar');
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(id, ctx);

  const result = await client.query(
    `UPDATE tables
     SET ${setClauses.join(', ')}
     WHERE id = $${paramIndex} AND restaurant_id = $${paramIndex + 1}
     RETURNING id, restaurant_id, name, code, capacity, status, current_session_id, created_at, updated_at`,
    values
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Mesa no encontrada');
  }

  return result.rows[0];
}

async function setCurrentSessionClient(
  client: PoolClient,
  tableId: string,
  sessionId: string | null
): Promise<void> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `UPDATE tables
     SET current_session_id = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3`,
    [sessionId, tableId, ctx]
  );

  if (result.rowCount === 0) {
    throw new NotFoundError('Mesa no encontrada');
  }
}

// --- Métodos públicos que establecen su propio contexto de tenant ---

export async function createTableClient(client: PoolClient, input: CreateTableInput): Promise<Table> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  // Verificar límite del plan (max_tables, HU-7.1)
  const limitRes = await client.query(
    `SELECT p.max_tables,
            (SELECT COUNT(*) FROM tables t WHERE t.restaurant_id = $1)::int AS current_tables
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = $1
     LIMIT 1`,
    [ctx]
  );
  if (limitRes.rows.length > 0 && limitRes.rows[0].max_tables !== null) {
    const { max_tables, current_tables } = limitRes.rows[0];
    if (current_tables >= max_tables) {
      throw new ForbiddenError(`Límite de mesas del plan alcanzado (${max_tables})`);
    }
  }

  const existing = await client.query(
    'SELECT id FROM tables WHERE restaurant_id = $1 AND code = $2',
    [ctx, input.code]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError(`Ya existe una mesa con el código '${input.code}'`);
  }

  const result = await client.query(
    `INSERT INTO tables (restaurant_id, name, code, capacity, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, restaurant_id, name, code, capacity, status, current_session_id, created_at, updated_at`,
    [ctx, input.name, input.code, input.capacity || 1, input.status || 'active']
  );
  return result.rows[0];
}

export async function createTable(restaurantId: string, input: CreateTableInput): Promise<Table> {
  return runWithRestaurant(restaurantId, (client) => createTableClient(client, input));
}

/**
 * Obtiene una mesa por ID dentro del contexto de un restaurante.
 * restaurantId se usa para establecer el contexto de tenant (RLS).
 */
export async function getTableById(restaurantId: string, id: string): Promise<Table> {
  return runWithRestaurant(restaurantId, (client) => getTableByIdClient(client, id));
}

export async function getTableByCode(restaurantId: string, code: string): Promise<Table> {
  return runWithRestaurant(restaurantId, (client) => getTableByCodeClient(client, code));
}

export async function listTables(restaurantId: string): Promise<Table[]> {
  return runWithRestaurant(restaurantId, (client) => listTablesClient(client));
}

export async function updateTable(
  restaurantId: string,
  id: string,
  updates: UpdateTableInput
): Promise<Table> {
  return runWithRestaurant(restaurantId, (client) => updateTableClient(client, id, updates));
}

export async function setCurrentSession(
  restaurantId: string,
  tableId: string,
  sessionId: string | null
): Promise<void> {
  return runWithRestaurant(restaurantId, (client) => setCurrentSessionClient(client, tableId, sessionId));
}

export async function deleteTable(
  restaurantId: string,
  id: string
): Promise<{ deleted: boolean; archived: boolean }> {
  return runWithRestaurant(restaurantId, async (client) => {
    const ctx = await assertTenantContext(client);
    if (!ctx) {
      throw new Error('Contexto de tenant no establecido');
    }

    const table = await getTableByIdClient(client, id);
    if (table.current_session_id) {
      throw new ConflictError('No se puede borrar una mesa con una sesión abierta');
    }

    const openCheck = await client.query(
      `SELECT 1 FROM table_sessions WHERE table_id = $1 AND restaurant_id = $2 AND status = 'open' LIMIT 1`,
      [id, ctx]
    );
    if (openCheck.rows.length > 0) {
      throw new ConflictError('No se puede borrar una mesa con una sesión abierta');
    }

    // Si tiene historial previo cerrado, desactivar la mesa y revocar QR para no borrar ventas históricas
    const historyCheck = await client.query(
      `SELECT 1 FROM table_sessions WHERE table_id = $1 AND restaurant_id = $2 LIMIT 1`,
      [id, ctx]
    );
    if (historyCheck.rows.length > 0) {
      await client.query(
        `UPDATE table_qr_tokens SET active = FALSE, revoked_at = NOW(), updated_at = NOW()
         WHERE table_id = $1 AND restaurant_id = $2 AND active = TRUE`,
        [id, ctx]
      );
      await client.query(
        `UPDATE tables SET status = 'inactive', updated_at = NOW()
         WHERE id = $1 AND restaurant_id = $2`,
        [id, ctx]
      );
      return { deleted: false, archived: true };
    }

    await client.query(
      `DELETE FROM tables WHERE id = $1 AND restaurant_id = $2`,
      [id, ctx]
    );
    return { deleted: true, archived: false };
  });
}

export default {
  createTable,
  getTableById,
  getTableByCode,
  listTables,
  updateTable,
  setCurrentSession,
  deleteTable,
};
