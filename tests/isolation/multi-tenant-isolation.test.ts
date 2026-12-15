import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

// Pool administrador (propietario/superusuario) solo para preparar y limpiar datos de prueba
const adminPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_ADMIN_USER || process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
});

// Pool de aplicación (rol saas_app, SIN BYPASSRLS, sujeto estrictamente a RLS)
const appPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_APP_USER || 'saas_app',
  password: process.env.DB_APP_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
});

// IDs de prueba para dos restaurantes
let restaurantAId: string;
let restaurantBId: string;
let userAId: string;
let userBId: string;
let tableAId: string;
let tableBId: string;
let sessionAId: string;
let sessionBId: string;

beforeAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');

    // Asegurar rol por defecto antes de crear membresías
    await client.query(
      `INSERT INTO roles (name, scope, description)
       VALUES ('restaurant_owner', 'restaurant', 'Dueño de restaurante')
       ON CONFLICT (name) DO NOTHING`
    );

    // Crear dos restaurantes
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Restaurante A Prueba', 'restoa@test.com', 'resto-a-prueba', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Restaurante B Prueba', 'restob@test.com', 'restob-prueba', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    // Crear usuarios
    const userResA = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('userA@test.com', 'hash_falso', 'Usuario A')
       RETURNING id`
    );
    userAId = userResA.rows[0].id;

    const userResB = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('userB@test.com', 'hash_falso', 'Usuario B')
       RETURNING id`
    );
    userBId = userResB.rows[0].id;

    // Crear membresías
    await client.query(
      `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id)
       VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'restaurant_owner' LIMIT 1))`,
      [restaurantAId, userAId]
    );
    await client.query(
      `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id)
       VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'restaurant_owner' LIMIT 1))`,
      [restaurantBId, userBId]
    );

    // Crear mesas para cada restaurante
    const tableResA = await client.query(
      `INSERT INTO tables (restaurant_id, name, code, capacity, status)
       VALUES ($1, 'Mesa 1', 'M-001', 4, 'active')
       RETURNING id`,
      [restaurantAId]
    );
    tableAId = tableResA.rows[0].id;

    const tableResB = await client.query(
      `INSERT INTO tables (restaurant_id, name, code, capacity, status)
       VALUES ($1, 'Mesa 1', 'M-001', 4, 'active')
       RETURNING id`,
      [restaurantBId]
    );
    tableBId = tableResB.rows[0].id;

    // Crear sesiones de mesa para cada restaurante
    const sessionResA = await client.query(
      `INSERT INTO table_sessions (restaurant_id, table_id, status)
       VALUES ($1, $2, 'open')
       RETURNING id`,
      [restaurantAId, tableAId]
    );
    sessionAId = sessionResA.rows[0].id;

    const sessionResB = await client.query(
      `INSERT INTO table_sessions (restaurant_id, table_id, status)
       VALUES ($1, $2, 'open')
       RETURNING id`,
      [restaurantBId, tableBId]
    );
    sessionBId = sessionResB.rows[0].id;

    // Crear órdenes para cada restaurante
    await client.query(
      `INSERT INTO orders (restaurant_id, session_id, waiter_id, folio, status, total_amount)
       VALUES ($1, $2, $3, 'ORD-A-001', 'pending', 100.00)`,
      [restaurantAId, sessionAId, userAId]
    );

    await client.query(
      `INSERT INTO orders (restaurant_id, session_id, waiter_id, folio, status, total_amount)
       VALUES ($1, $2, $3, 'ORD-B-001', 'pending', 200.00)`,
      [restaurantBId, sessionBId, userBId]
    );

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM orders WHERE folio IN ('ORD-A-001', 'ORD-B-001')`);
    await client.query(`DELETE FROM table_sessions WHERE id IN ($1, $2)`, [sessionAId, sessionBId]);
    await client.query(`DELETE FROM tables WHERE id IN ($1, $2)`, [tableAId, tableBId]);
    await client.query(`DELETE FROM restaurant_memberships WHERE user_id IN ($1, $2)`, [userAId, userBId]);
    await client.query(`DELETE FROM users WHERE email IN ($1, $2)`, ['userA@test.com', 'userB@test.com']);
    await client.query(`DELETE FROM restaurants WHERE slug IN ($1, $2)`, ['resto-a-prueba', 'restob-prueba']);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

function expectRLSEnabledAndForced(tableName: string) {
  it(`debe tener RLS y FORCE RLS habilitados en la tabla ${tableName}`, async () => {
    const result = await adminPool.query(
      `SELECT c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = $1`,
      [tableName]
    );
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].relrowsecurity).toBe(true);
    expect(result.rows[0].relforcerowsecurity).toBe(true);
  });
}

// ============================================================
// Pruebas de rol de aplicación y RLS/FORCE RLS habilitado
// ============================================================
describe('Row Level Security (RLS) y rol saas_app', () => {
  it('el rol de aplicación saas_app NO debe tener BYPASSRLS ni SUPERUSER', async () => {
    const result = await adminPool.query(
      `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'saas_app'`
    );
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].rolsuper).toBe(false);
    expect(result.rows[0].rolbypassrls).toBe(false);
  });

  expectRLSEnabledAndForced('restaurants');
  expectRLSEnabledAndForced('tables');
  expectRLSEnabledAndForced('orders');
  expectRLSEnabledAndForced('bills');
  expectRLSEnabledAndForced('payments');
  expectRLSEnabledAndForced('table_sessions');
  expectRLSEnabledAndForced('restaurant_memberships');
});

// ============================================================
// Pruebas de aislamiento de lectura (como saas_app)
// ============================================================
describe('Aislamiento de lectura entre restaurantes', () => {
  it('contexto restaurante A NO puede leer órdenes del restaurante B', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantAId]);

      const result = await client.query(
        `SELECT id FROM orders WHERE folio = 'ORD-B-001'`
      );

      expect(result.rows.length).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  it('contexto restaurante B NO puede leer órdenes del restaurante A', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantBId]);

      const result = await client.query(
        `SELECT id FROM orders WHERE folio = 'ORD-A-001'`
      );

      expect(result.rows.length).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  it('contexto restaurante A puede leer sus propias órdenes', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantAId]);

      const result = await client.query(
        `SELECT id FROM orders WHERE folio = 'ORD-A-001'`
      );

      expect(result.rows.length).toBe(1);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });

  it('sin contexto de tenant, las consultas a tablas de tenant devuelven vacío', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`SELECT id FROM orders LIMIT 1`);
      expect(result.rows.length).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});

// ============================================================
// Pruebas de aislamiento de escritura (como saas_app)
// ============================================================
describe('Aislamiento de escritura entre restaurantes', () => {
  it('contexto restaurante A NO puede insertar sesiones para restaurante B', async () => {
    const client = await appPool.connect();
    let blockedError: { code?: string } | null = null;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantAId]);

      await client.query(
        `INSERT INTO table_sessions (restaurant_id, table_id, status)
         VALUES ($1, $2, 'open')
         RETURNING id`,
        [restaurantBId, tableBId]
      );

      await client.query('ROLLBACK');
    } catch (error: any) {
      blockedError = error;
      await client.query('ROLLBACK').catch(() => {});
    } finally {
      client.release();
    }

    expect(blockedError).not.toBeNull();
    expect(blockedError?.code).toBe('42501'); // insufficient_privilege / violación RLS
  });

  it('contexto restaurante A NO puede actualizar órdenes del restaurante B', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantAId]);

      const result = await client.query(
        `UPDATE orders SET status = 'cancelled' WHERE folio = 'ORD-B-001'`
      );

      expect(result.rowCount).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});

// ============================================================
// Pruebas de contexto transaccional (set_config local)
// ============================================================
describe('Contexto de restaurante por transacción (set_config local)', () => {
  it('el contexto de tenant no persiste entre transacciones', async () => {
    const client1 = await appPool.connect();
    try {
      await client1.query('BEGIN');
      await client1.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantAId]);

      const ctx1 = await client1.query(
        "SELECT current_setting('app.current_restaurant_id', true) AS rid"
      );
      expect(ctx1.rows[0].rid).toBe(restaurantAId);
      await client1.query('COMMIT');
    } finally {
      client1.release();
    }

    const client2 = await appPool.connect();
    try {
      await client2.query('BEGIN');

      const ctx2 = await client2.query(
        "SELECT NULLIF(current_setting('app.current_restaurant_id', true), '') AS rid"
      );
      expect(ctx2.rows[0].rid).toBeNull();
      await client2.query('COMMIT');
    } finally {
      client2.release();
    }
  });

  it('el contexto se aplica correctamente con app.set_tenant_context()', async () => {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT app.set_tenant_context($1)', [restaurantBId]);

      const ctx = await client.query(
        "SELECT current_setting('app.current_restaurant_id', true) AS rid"
      );
      expect(ctx.rows[0].rid).toBe(restaurantBId);

      const orders = await client.query(
        `SELECT folio FROM orders WHERE folio = 'ORD-B-001'`
      );
      expect(orders.rows.length).toBe(1);

      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});

// ============================================================
// Pruebas de usuario sin membresía
// ============================================================
describe('Usuario sin membresía', () => {
  it('usuario sin membresía activa no tiene acceso a ningún restaurante', async () => {
    const userRes = await adminPool.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('nouser@test.com', 'hash', 'Usuario sin membresía')
       RETURNING id`
    );
    const noMemberId = userRes.rows[0].id;

    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `SELECT 1 FROM restaurant_memberships
         WHERE user_id = $1 AND is_active = TRUE
         LIMIT 1`,
        [noMemberId]
      );
      expect(result.rows.length).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
      await adminPool.query('DELETE FROM users WHERE id = $1', [noMemberId]);
    }
  });
});
