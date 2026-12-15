import { PoolClient } from 'pg';
import { withTenantContext, assertTenantContext, withTransaction } from '../../../shared/db/connection';
import { NotFoundError, ForbiddenError } from '../../../shared/errors';

export interface Restaurant {
  id: string;
  name: string;
  email: string;
  status: string;
  slug: string;
  currency: string;
  timezone: string;
}

export interface CreateRestaurantInput {
  name: string;
  email: string;
  slug: string;
  currency?: string;
  timezone?: string;
}

/**
 * Obtiene un restaurante por su ID.
 * Debe ejecutarse dentro de un contexto de tenant (runWithRestaurant).
 */
export async function getRestaurantById(client: PoolClient, id: string): Promise<Restaurant> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, name, email, status, slug, currency, timezone
     FROM restaurants
     WHERE id = $1`,
    [id]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Restaurante no encontrado');
  }

  return result.rows[0];
}

/**
 * Crea un restaurante (operación de plataforma, sin contexto de tenant específico
 * porque el restaurante aún no existe).
 */
export async function createRestaurant(input: CreateRestaurantInput): Promise<Restaurant> {
  return withTransaction(async (client: PoolClient) => {
    const result = await client.query(
      `INSERT INTO restaurants (name, email, slug, currency, timezone, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING id, name, email, status, slug, currency, timezone`,
      [input.name, input.email, input.slug, input.currency || 'MXN', input.timezone || 'America/Mexico_City']
    );
    return result.rows[0];
  });
}

/**
 * Actualiza un restaurante. Debe ejecutarse dentro del contexto del restaurante.
 */
export async function updateRestaurant(
  client: PoolClient,
  id: string,
  updates: Partial<CreateRestaurantInput>
): Promise<Restaurant> {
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
  if (updates.email !== undefined) {
    setClauses.push(`email = $${paramIndex++}`);
    values.push(updates.email);
  }
  if (updates.currency !== undefined) {
    setClauses.push(`currency = $${paramIndex++}`);
    values.push(updates.currency);
  }
  if (updates.timezone !== undefined) {
    setClauses.push(`timezone = $${paramIndex++}`);
    values.push(updates.timezone);
  }

  if (setClauses.length === 0) {
    throw new Error('No hay campos para actualizar');
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(id);

  const result = await client.query(
    `UPDATE restaurants
     SET ${setClauses.join(', ')}
     WHERE id = $${paramIndex}
     RETURNING id, name, email, status, slug, currency, timezone`,
    values
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Restaurante no encontrado');
  }

  return result.rows[0];
}

export default {
  getRestaurantById,
  createRestaurant,
  updateRestaurant,
};
