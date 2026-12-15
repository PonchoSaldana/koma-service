import dotenv from 'dotenv';
import { Pool } from 'pg';
import { createTableClient } from '../../src/modules/tables/tables/repository';
import { openSession, closeSession } from '../../src/modules/tables/sessions/repository';
import { createProduct, updateProduct, setProductAvailability } from '../../src/modules/catalog/repository';
import {
  approveOrder,
  cancelOrder,
  createOrder,
  getOrderById,
  listKitchenQueue,
  listOrdersBySession,
  transitionOrderStatus,
} from '../../src/modules/orders/repository';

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
let waiterAId: string;
let adminAId: string;
let tableAId: string;
let sessionAId: string;
let productAId: string;
let order1Id: string;
let order2Id: string;

beforeAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Orders Resto A', 'orda@test.com', 'ord-resto-a', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Orders Resto B', 'ordb@test.com', 'ord-resto-b', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    const waiterRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('ordwaiter@test.com', 'hash_falso', 'Mesero A')
       RETURNING id`
    );
    waiterAId = waiterRes.rows[0].id;

    const adminRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('ordadmin@test.com', 'hash_falso', 'Admin A')
       RETURNING id`
    );
    adminAId = adminRes.rows[0].id;

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const table = await withAppTenant(restaurantAId, (client) =>
    createTableClient(client, { name: 'Mesa Pedidos 1', code: 'MP-01', capacity: 4 })
  );
  tableAId = table.id;

  const session = await withAppTenant(restaurantAId, (client) =>
    openSession(client, { table_id: tableAId, device_fingerprint: 'ord-device-1' })
  );
  sessionAId = session.id;

  const product = await withAppTenant(restaurantAId, (client) =>
    createProduct(client, {
      name: 'Enchiladas Verdes',
      description: 'Pollo con salsa verde',
      price: 116.0, // con IVA 16% incluido => subtotal 100.00, IVA 16.00
      tax_rate: 0.16,
    })
  );
  productAId = product.id;
});

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM audit_logs WHERE restaurant_id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM restaurants WHERE id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM users WHERE id IN ($1, $2)`, [waiterAId, adminAId]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Sprint 4 — Pedidos, snapshots (D3), aprobación (D7), cancelación (D6) y cocina', () => {
  it('crea pedido en pending con snapshot de precio/impuesto (D3) y lo oculta de cocina (D7)', async () => {
    const order = await withAppTenant(restaurantAId, (client) =>
      createOrder(client, {
        session_id: sessionAId,
        items: [{ product_id: productAId, quantity: 2, notes: 'Sin crema' }],
        notes: 'Mesa con prisa',
      })
    );

    order1Id = order.id;
    expect(order.status).toBe('pending');
    expect(Number(order.total_amount)).toBe(232);
    expect(Number(order.subtotal)).toBe(200);
    expect(Number(order.tax_total)).toBe(32);
    expect(order.items?.length).toBe(1);
    expect(order.items?.[0].product_name).toBe('Enchiladas Verdes');

    // No debe aparecer en cocina antes de aprobación
    const queue = await withAppTenant(restaurantAId, (client) => listKitchenQueue(client));
    expect(queue.find((o) => o.id === order1Id)).toBeUndefined();

    // Cambiar precio en catálogo NO altera el snapshot histórico (D3)
    await withAppTenant(restaurantAId, (client) =>
      updateProduct(client, productAId, { name: 'Enchiladas Premium', price: 200.0 })
    );
    const reloaded = await withAppTenant(restaurantAId, (client) => getOrderById(client, order1Id));
    expect(reloaded.items?.[0].product_name).toBe('Enchiladas Verdes');
    expect(Number(reloaded.items?.[0].unit_price)).toBe(116);
  });

  it('aislamiento RLS: restaurante B no puede ver ni aprobar pedidos de restaurante A', async () => {
    const crossList = await withAppTenant(restaurantBId, (client) =>
      listOrdersBySession(client, sessionAId)
    );
    expect(crossList.length).toBe(0);

    await expect(
      withAppTenant(restaurantBId, (client) => approveOrder(client, order1Id, waiterAId))
    ).rejects.toThrow();
  });

  it('mesero aprueba pedido (pending -> accepted) y cocina completa el flujo hasta delivered', async () => {
    const approved = await withAppTenant(restaurantAId, (client) =>
      approveOrder(client, order1Id, waiterAId)
    );
    expect(approved.status).toBe('accepted');
    expect(approved.approved_by).toBe(waiterAId);
    expect(approved.approved_at).not.toBeNull();

    const queue = await withAppTenant(restaurantAId, (client) => listKitchenQueue(client));
    expect(queue.find((o) => o.id === order1Id)).toBeDefined();

    const prep = await withAppTenant(restaurantAId, (client) =>
      transitionOrderStatus(client, order1Id, 'in_preparing', waiterAId)
    );
    expect(prep.status).toBe('in_preparing');

    const ready = await withAppTenant(restaurantAId, (client) =>
      transitionOrderStatus(client, order1Id, 'ready', waiterAId)
    );
    expect(ready.status).toBe('ready');

    const delivered = await withAppTenant(restaurantAId, (client) =>
      transitionOrderStatus(client, order1Id, 'delivered', waiterAId)
    );
    expect(delivered.status).toBe('delivered');

    // Transición inválida después de delivered
    await expect(
      withAppTenant(restaurantAId, (client) =>
        transitionOrderStatus(client, order1Id, 'in_preparing', waiterAId)
      )
    ).rejects.toThrow();
  });

  it('cancelación auditada (D6): mesero no cancela en preparación; admin sí, conservando historial', async () => {
    const order2 = await withAppTenant(restaurantAId, (client) =>
      createOrder(client, {
        session_id: sessionAId,
        items: [{ product_id: productAId, quantity: 1 }],
      })
    );
    order2Id = order2.id;

    await withAppTenant(restaurantAId, (client) => approveOrder(client, order2Id, waiterAId));
    await withAppTenant(restaurantAId, (client) =>
      transitionOrderStatus(client, order2Id, 'in_preparing', waiterAId)
    );

    // Mesero NO puede cancelar en preparación
    await expect(
      withAppTenant(restaurantAId, (client) =>
        cancelOrder(client, order2Id, {
          cancelled_by: waiterAId,
          actor_role: 'waiter',
          reason: 'Cliente cambió de opinión',
        })
      )
    ).rejects.toThrow(/administrador/i);

    // Admin SÍ puede cancelar con motivo obligatorio
    const cancelled = await withAppTenant(restaurantAId, (client) =>
      cancelOrder(client, order2Id, {
        cancelled_by: adminAId,
        actor_role: 'restaurant_admin',
        reason: 'Ingrediente agotado en cocina',
      })
    );
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelled_by).toBe(adminAId);
    expect(cancelled.cancellation_reason).toBe('Ingrediente agotado en cocina');

    // El pedido sigue existiendo en BD (no se borró historial)
    const auditRes = await adminPool.query(
      `SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at ASC`,
      [order2Id]
    );
    const actions = auditRes.rows.map((r) => r.action);
    expect(actions).toContain('order_created');
    expect(actions).toContain('order_approved');
    expect(actions).toContain('order_cancelled');
  });

  it('rechaza pedidos de productos no disponibles y de sesiones cerradas', async () => {
    await withAppTenant(restaurantAId, (client) =>
      setProductAvailability(client, productAId, false)
    );
    await expect(
      withAppTenant(restaurantAId, (client) =>
        createOrder(client, {
          session_id: sessionAId,
          items: [{ product_id: productAId, quantity: 1 }],
        })
      )
    ).rejects.toThrow(/disponible/i);

    // Rehabilitar producto, liquidar saldo de la sesión y cerrarla
    await withAppTenant(restaurantAId, (client) =>
      setProductAvailability(client, productAId, true)
    );
    await adminPool.query(
      `UPDATE table_sessions SET amount_paid = total_amount, amount_pending = 0 WHERE id = $1`,
      [sessionAId]
    );
    await withAppTenant(restaurantAId, (client) =>
      closeSession(client, sessionAId, { closed_by: adminAId })
    );

    await expect(
      withAppTenant(restaurantAId, (client) =>
        createOrder(client, {
          session_id: sessionAId,
          items: [{ product_id: productAId, quantity: 1 }],
        })
      )
    ).rejects.toThrow(/cerrada/i);
  });
});
