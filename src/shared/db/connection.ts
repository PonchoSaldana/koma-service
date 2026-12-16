import { Pool, PoolClient, QueryResult } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: boolean | { rejectUnauthorized: boolean };
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}

function buildConfigFromEnv(prefix: string = 'DB'): DatabaseConfig {
  const databaseUrl = prefix === 'DB' && !process.env.DB_HOST ? process.env.DATABASE_URL : undefined;
  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const useSsl = process.env.DB_SSL === 'true' || sslMode === 'require' || sslMode === 'verify-full';
    return {
      host: parsed.hostname,
      port: parseInt(parsed.port || '5432', 10),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, ''),
      ssl: useSsl ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' } : undefined,
      max: parseInt(process.env.DB_MAX_CONNECTIONS || '10', 10),
      idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS || '30000', 10),
      connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT_MS || '5000', 10),
    };
  }

  const useSsl = process.env.DB_SSL === 'true';
  return {
    host: process.env[`${prefix}_HOST`] || (prefix === 'DB' ? process.env.PGHOST : undefined) || 'localhost',
    port: parseInt(process.env[`${prefix}_PORT`] || (prefix === 'DB' ? process.env.PGPORT : undefined) || '5432', 10),
    user: process.env[`${prefix}_USER`] || (prefix === 'DB' ? process.env.PGUSER : undefined) || 'saas_app',
    password:
      process.env[`${prefix}_PASSWORD`] || (prefix === 'DB' ? process.env.PGPASSWORD : undefined) || 'change_me_in_production',
    database: process.env[`${prefix}_NAME`] || (prefix === 'DB' ? process.env.PGDATABASE : undefined) || 'saas_restaurants',
    ssl: useSsl ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' } : undefined,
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

let sharedPool: Pool | null = null;
let sharedPoolKey: string | null = null;

function getConfigKey(config: DatabaseConfig): string {
  return `${config.host}:${config.port}:${config.database}:${config.user}`;
}

export function createPool(config: DatabaseConfig): Pool {
  return new Pool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    ssl: config.ssl,
    max: config.max,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
  });
}

/**
 * Devuelve un Pool singleton reutilizable para evitar crear y destruir conexiones en cada consulta.
 */
export function getSharedPool(): Pool {
  const currentConfig = buildConfigFromEnv('DB');
  const key = getConfigKey(currentConfig);
  if (!sharedPool || sharedPoolKey !== key) {
    if (sharedPool) {
      sharedPool.end().catch(() => {});
    }
    sharedPool = createPool(currentConfig);
    sharedPoolKey = key;
  }
  return sharedPool;
}

export async function closeSharedPool(): Promise<void> {
  if (sharedPool) {
    const toClose = sharedPool;
    sharedPool = null;
    sharedPoolKey = null;
    await toClose.end();
  }
}

/**
 * Ejecuta una consulta SQL simple (sin transacción).
 * Nota: Para operaciones de tenant, usar `withTenantContext` o `withTransaction`.
 */
export async function query(text: string, params?: unknown[]): Promise<QueryResult> {
  return getSharedPool().query(text, params);
}

/**
 * Ejecuta una función dentro de una transacción con contexto de tenant establecido.
 * El contexto se configura con set_config(..., true) al inicio de la transacción y se
 * descarta automáticamente al hacer COMMIT/ROLLBACK, seguro para PgBouncer en modo transacción.
 */
export async function withTenantContext<T>(
  restaurantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getSharedPool().connect();

  try {
    await client.query('BEGIN');

    await client.query(
      "SELECT set_config('app.current_restaurant_id', $1, true)",
      [restaurantId]
    );

    const result = await fn(client);

    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Ejecuta una función dentro de una transacción sin contexto de tenant
 * (para operaciones de plataforma que no pertenecen a un restaurante específico).
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getSharedPool().connect();

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function assertTenantContext(client: PoolClient): Promise<string | null> {
  const result = await client.query(
    "SELECT NULLIF(current_setting('app.current_restaurant_id', true), '') AS restaurant_id"
  );
  return result.rows[0]?.restaurant_id || null;
}

export default {
  createPool,
  getSharedPool,
  closeSharedPool,
  query,
  withTenantContext,
  withTransaction,
  assertTenantContext,
  dbConfig,
  pgBouncerConfig,
};
