import { Pool, PoolClient, QueryResult } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

function buildConfigFromEnv(prefix: string = 'DB'): DatabaseConfig {
  return {
    host: process.env[`${prefix}_HOST`] || 'localhost',
    port: parseInt(process.env[`${prefix}_PORT`] || '5432', 10),
    user: process.env[`${prefix}_USER`] || 'saas_app',
    password: process.env[`${prefix}_PASSWORD`] || 'change_me_in_production',
    database: process.env[`${prefix}_NAME`] || 'saas_restaurants',
    max: parseInt(process.env.DB_MAX_CONNECTIONS || '10', 10),
    idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS || '30000', 10),
    connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT_MS || '5000', 10),
  };
}

export const dbConfig: DatabaseConfig = buildConfigFromEnv('DB');
export const pgBouncerConfig: DatabaseConfig = buildConfigFromEnv('PGBOUNCER');

export interface TenantContext {
  restaurantId: string;
}

/**
 * Crea un pool de conexiones PostgreSQL.
 * Por defecto usa la configuración directa de DB. Si PGBOUNCER está configurado,
 * se puede usar en su lugar para transaction pooling.
 */
export function createPool(config: DatabaseConfig): Pool {
  return new Pool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    max: config.max,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
  });
}

/**
 * Ejecuta una consulta SQL simple (sin transacción).
 * Nota: Para operaciones de tenant, usar `withTenantContext` o `withTransaction`.
 */
export async function query(text: string, params?: unknown[]): Promise<QueryResult> {
  const pool = createPool(dbConfig);
  try {
    return await pool.query(text, params);
  } finally {
    await pool.end();
  }
}

/**
 * Ejecuta una función dentro de una transacción con contexto de tenant establecido.
 * El contexto se configura con SET LOCAL app.current_restaurant_id al inicio de la
 * transacción y se descarta automáticamente al hacer COMMIT/ROLLBACK, lo cual es
 * seguro para usar con PgBouncer en modo transacción.
 *
 * @param restaurantId - UUID del restaurante (contexto de tenant)
 * @param fn - Función que recibe un PoolClient y devuelve una promesa
 * @returns El resultado de la función
 */
export async function withTenantContext<T>(
  restaurantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = createPool(dbConfig);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Establecer contexto de tenant para esta transacción (local a la transacción)
    await client.query(
      "SELECT set_config('app.current_restaurant_id', $1, true)",
      [restaurantId]
    );

    const result = await fn(client);

    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {
      // Ignorar errores en el rollback
    });
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

/**
 * Ejecuta una función dentro de una transacción sin contexto de tenant
 * (para operaciones de plataforma que no pertenecen a un restaurante específico).
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = createPool(dbConfig);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {
      // Ignorar errores en el rollback
    });
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

/**
 * Verifica que el contexto de tenant esté establecido en la sesión/transacción actual.
 * Útil para depuración y pruebas de aislamiento.
 */
export async function assertTenantContext(client: PoolClient): Promise<string | null> {
  const result = await client.query(
    "SELECT current_setting('app.current_restaurant_id', true) AS restaurant_id"
  );
  return result.rows[0]?.restaurant_id || null;
}

export default {
  createPool,
  query,
  withTenantContext,
  withTransaction,
  assertTenantContext,
  dbConfig,
  pgBouncerConfig,
};
