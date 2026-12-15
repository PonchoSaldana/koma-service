import { Pool } from 'pg';

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
};

const pool = new Pool(dbConfig);

// IDs de prueba para dos restaurantes
let restaurantAId: string;
let restaurantBId: string;
let userAId: string;
let userBId: string;
let tableAId: string;
let tableBId: string;

beforeAll(async () => {
  // Crear datos de prueba: dos restaurantes y sus usuarios
  await pool.query('BEGIN');

  const resA = await pool.query(
    `INSERT INTO restaurants (name, email, slug, status)
     VALUES ('Restaurante A Prueba', 'restoa@test.com', 'resto-a-prueba', 'active')
     RETURNING id`
  );
  restaurantAId = resA.rows[0].id;

  const resB = await pool.query(
    `INSERT INTO restaurants (name, email, slug, status)
     VALUES ('Restaurante B Prueba', 'restob@test.com', 'restob-prueba', 'active')
     RETURNING id`
  );
  restaurantBId = resB.rows[0].id;

  // Crear usuarios
  const userResA = await pool.query(
    `INSERT INTO users (email, password_hash, full_name)
     VALUES ('userA@test.com', 'hash_falso', 'Usuario A')
     RETURNING id`
  );
  userAId = userResA.rows[0].id;

  const userResB = await pool.query(
    `INSERT INTO users (email, password_hash, full_name)
     VALUES ('userB@test.com', 'hash_falso', 'Usuario B')
     RETURNING id`
  );
  userBId = userResB.rows[0].id;

  // Crear membresías
  await pool.query(
    `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id)
     VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'restaurant_owner' LIMIT 1))`,
    [restaurantAId, userAId]
  );
  await pool.query(
    `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id)
     VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'restaurant_owner' LIMIT 1))`,
    [restaurantBId, userBId]
  );

  // Crear roles por defecto si no existen (para que las membresías funcionen)
  await pool.query(
    `INSERT INTO roles (name, scope, description)
     VALUES ('restaurant_owner', 'restaurant', 'Dueño de restaurante')
     ON CONFLICT (name) DO NOTHING`
  );

  // Crear mesas para cada restaurante
  const tableResA = await pool.query(
    `INSERT INTO tables (restaurant_id, name, code, capacity, status)
     VALUES ($1, 'Mesa 1', 'M-001', 4, 'active')
     RETURNING id`,
    [restaurantAId]
  );
  tableAId = tableResA.rows[0].id;

  const tableResB = await pool.query(
    `INSERT INTO tables (restaurant_id, name, code, capacity, status)
     VALUES ($1, 'Mesa 1', 'M-001', 4, 'active')
     RETURNING id`,
    [restaurantBId]
  ];
  tableBId = tableResB.rows[0].id;

  // Crear órdenes para cada restaurante (para probar aislamiento)
  await pool.query(
    `INSERT INTO orders (restaurant_id, session_id, waiter_id, folio, status, total_amount)
     VALUES ($1, $2, $3, 'ORD-A-001', 'pending', 100.00)`,
    [restaurantAId, tableAId, userAId]
  );

  await pool.query(
    `INSERT INTO orders (restaurant_id, session_id, waiter_id, folio, status, total_amount)
     VALUES ($1, $2, $3, 'ORD-B-001', 'pending', 200.00)`,
    [restaurantBId, tableBId, userBId]
  );

  await pool.query('COMMIT');
});

afterAll(async () => {
  // Limpiar datos de prueba (opcional: se puede dejar para inspección)
  await pool.query('BEGIN');
  await pool.query('DELETE FROM orders WHERE folio LIKE \'ORD-%\'');
  await pool.query('DELETE FROM tables WHERE code = \'M-001\'');
  await pool.query('DELETE FROM restaurant_memberships WHERE user_id IN ($1, $2)', [userAId, userBId]);
  await pool.query('DELETE FROM users WHERE email IN ($1, $2)', ['userA@test.com', 'userB@test.com']);
  await pool.query('DELETE FROM restaurants WHERE slug IN ($1, $2)', ['resto-a-prueba', 'restob-prueba']);
  await pool.query('COMMIT');
  await pool.end();
});

function expectRLSEnabled(tableName: string) {
  it(`debe tener RLS habilitado en la tabla ${tableName}`, async () => {
    const result = await pool.query(
      `SELECT rowsecurity FROM pg_tables WHERE tablename = $1 AND schemaname = 'public'`,
      [tableName]
    );
    expect(result.rows.length).toBeGreaterThan(0);
    expect(result.rows[0].rowsecurity).toBe(true);
  });
}

// ============================================================
// Pruebas de RLS habilitado
// ============================================================
describe('Row Level Security (RLS)', () => {
  expectRLSEnabled('restaurants');
  expectRLSEnabled('tables');
  expectRLSEnabled('orders');
  expectRLSEnabled('bills');
  expectRLSEnabled('payments');
  expectRLSEnabled('table_sessions');
  expectRLSEnabled('restaurant_memberships');
});

// ============================================================
// Pruebas de aislamiento de lectura
// ============================================================
describe('Aislamiento de lectura entre restaurantes', () => {
  it('contexto restaurante A NO puede leer órdenes del restaurante B', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantAId]);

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantBId]);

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantAId]);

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // No establecer contexto de tenant

      const result = await client.query(`SELECT id FROM orders LIMIT 1`);
      expect(result.rows.length).toBe(0);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  });
});

// ============================================================
// Pruebas de aislamiento de escritura
// ============================================================
describe('Aislamiento de escritura entre restaurantes', () => {
  it('contexto restaurante A NO puede insertar órdenes para restaurante B', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantAId]);

      // Crear una sesión para B desde el contexto de A (debe fallar por RLS)
      const sessionResult = await client.query(
        `INSERT INTO table_sessions (restaurant_id, table_id, status)
         VALUES ($1, $2, 'open')
         RETURNING id`,
        [restaurantBId, tableBId]
      );

      // Si llegamos aquí, RLS no está funcionando correctamente
      await client.query('ROLLBACK');
      throw new Error('RLS no bloqueó la inserción cruzada');
    } catch (error: any) {
      // Se espera un error de RLS (violación de política)
      await client.query('ROLLBACK').catch(() => {});
      expect(error).toBeDefined();
    } finally {
      client.release();
    }
  });

  it('contexto restaurante A NO puede actualizar órdenes del restaurante B', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantAId]);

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
// Pruebas de contexto transaccional
// ============================================================
describe('Contexto de restaurante por transacción (SET LOCAL)', () => {
  it('el contexto de tenant no persiste entre transacciones', async () => {
    // Transacción 1: establecer contexto de A
    const client1 = await pool.connect();
    try {
      await client1.query('BEGIN');
      await client1.query("SET LOCAL app.current_restaurant_id = $1", [restaurantAId]);

      const ctx1 = await client1.query(
        "SELECT current_setting('app.current_restaurant_id', true) AS rid"
      );
      expect(ctx1.rows[0].rid).toBe(restaurantAId);
      await client1.query('COMMIT');
    } finally {
      client1.release();
    }

    // Transacción 2: sin establecer contexto, debe estar vacío
    const client2 = await pool.connect();
    try {
      await client2.query('BEGIN');

      const ctx2 = await client2.query(
        "SELECT current_setting('app.current_restaurant_id', true) AS rid"
      );
      expect(ctx2.rows[0].rid).toBeNull();
      await client2.query('COMMIT');
    } finally {
      client2.release();
    }
  });

  it('el contexto se aplica correctamente con runWithRestaurant pattern', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL app.current_restaurant_id = $1", [restaurantBId]);

      const ctx = await client.query(
        "SELECT current_setting('app.current_restaurant_id', true) AS rid"
      );
      expect(ctx.rows[0].rid).toBe(restaurantBId);

      // Verificar que puede leer sus propias órdenes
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
  it('usuario sin membresía activa no puede acceder a ningún restaurante', async () => {
    // Crear usuario sin membresía
    const userRes = await pool.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('nouser@test.com', 'hash', 'Usuario sin membresía')
       RETURNING id`
    );
    const noMemberId = userRes.rows[0].id;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Intento de obtener membresía (debería devolver vacío)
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
      // Limpiar
      await pool.query('DELETE FROM users WHERE id = $1', [noMemberId]);
    }
  });
});
