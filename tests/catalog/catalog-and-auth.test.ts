import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import {
  createCategory,
  createProduct,
  listCategories,
  listProducts,
  setProductAvailability,
  updateProduct,
} from '../../src/modules/catalog/repository';
import { generateStaffToken, verifyStaffToken } from '../../src/shared/auth/staff-jwt';

dotenv.config();

const adminPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_ADMIN_USER || process.env.DB_USER || 'saas_restaurants',
  password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
});

const appPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_APP_USER || 'saas_app',
  password: process.env.DB_APP_PASSWORD || 'change_me_in_production',
  database: process.env.DB_NAME || 'saas_restaurants',
});

async function withAppTenant<T>(restaurantId: string, fn: (client: any) => Promise<T>): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_restaurant_id', $1, true)", [restaurantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

let restaurantAId: string;
let restaurantBId: string;
let ownerAId: string;
let categoryAId: string;
let productAId: string;

beforeAll(async () => {
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_secret_at_least_32_characters_long';

  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Catalog Resto A', 'cata@test.com', 'cat-resto-a', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Catalog Resto B', 'catb@test.com', 'cat-resto-b', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    const hash = await bcrypt.hash('Secret123!', 10);
    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('catowner@test.com', $1, 'Owner Catalog')
       RETURNING id`,
      [hash]
    );
    ownerAId = userRes.rows[0].id;

    await client.query(
      `INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id)
       VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'restaurant_owner' LIMIT 1))`,
      [restaurantAId, ownerAId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM restaurants WHERE id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM users WHERE id = $1`, [ownerAId]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Catálogo de menú y autenticación de personal (RLS + FORCE RLS)', () => {
  it('menu_categories y products tienen RLS y FORCE RLS habilitados', async () => {
    const result = await adminPool.query(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname IN ('menu_categories', 'products')
       ORDER BY c.relname`
    );
    expect(result.rows.length).toBe(2);
    for (const row of result.rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it('resuelve membresías activas mediante app.get_user_memberships() como saas_app', async () => {
    const res = await appPool.query(`SELECT * FROM app.get_user_memberships($1)`, [ownerAId]);
    expect(res.rows.length).toBe(1);
    expect(res.rows[0].restaurant_id).toBe(restaurantAId);
    expect(res.rows[0].role_name).toBe('restaurant_owner');

    const token = generateStaffToken({
      user_id: ownerAId,
      restaurant_id: res.rows[0].restaurant_id,
      role: res.rows[0].role_name,
      email: 'catowner@test.com',
    });
    const decoded = verifyStaffToken(token);
    expect(decoded.restaurant_id).toBe(restaurantAId);
    expect(decoded.role).toBe('restaurant_owner');
  });

  it('crea categorías y productos en restaurante A y los aísla de restaurante B', async () => {
    const cat = await withAppTenant(restaurantAId, (client) =>
      createCategory(client, { name: 'Tacos', sort_order: 1 })
    );
    categoryAId = cat.id;

    const prod = await withAppTenant(restaurantAId, (client) =>
      createProduct(client, {
        category_id: categoryAId,
        name: 'Taco al Pastor',
        description: 'Con piña, cebolla y cilantro',
        price: 25.0,
        tax_rate: 0.16,
      })
    );
    productAId = prod.id;

    // Restaurante A ve sus propios datos
    const catsA = await withAppTenant(restaurantAId, (client) => listCategories(client));
    const prodsA = await withAppTenant(restaurantAId, (client) =>
      listProducts(client, { onlyAvailable: true, search: 'pastor' })
    );
    expect(catsA.length).toBe(1);
    expect(prodsA.length).toBe(1);
    expect(prodsA[0].name).toBe('Taco al Pastor');

    // Restaurante B NO ve categorías ni productos de A
    const catsB = await withAppTenant(restaurantBId, (client) => listCategories(client));
    const prodsB = await withAppTenant(restaurantBId, (client) => listProducts(client));
    expect(catsB.length).toBe(0);
    expect(prodsB.length).toBe(0);
  });

  it('impide asignar una categoría de restaurante A a un producto de restaurante B', async () => {
    await expect(
      withAppTenant(restaurantBId, (client) =>
        createProduct(client, {
          category_id: categoryAId,
          name: 'Producto inválido',
          price: 10,
        })
      )
    ).rejects.toThrow();
  });

  it('oculta productos no disponibles del filtro onlyAvailable (menú cliente)', async () => {
    await withAppTenant(restaurantAId, (client) =>
      setProductAvailability(client, productAId, false)
    );

    const clientMenu = await withAppTenant(restaurantAId, (client) =>
      listProducts(client, { onlyAvailable: true })
    );
    expect(clientMenu.length).toBe(0);

    const adminMenu = await withAppTenant(restaurantAId, (client) =>
      listProducts(client, { onlyAvailable: false })
    );
    expect(adminMenu.length).toBe(1);

    // Actualizar precio no rompe disponibilidad
    const updated = await withAppTenant(restaurantAId, (client) =>
      updateProduct(client, productAId, { price: 30.0, is_available: true })
    );
    expect(Number(updated.price)).toBe(30);
    expect(updated.is_available).toBe(true);
  });
});
