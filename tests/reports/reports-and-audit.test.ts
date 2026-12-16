import dotenv from 'dotenv';
import { Pool } from 'pg';
import { createTableClient } from '../../src/modules/tables/tables/repository';
import { openSession } from '../../src/modules/tables/sessions/repository';
import { createProduct } from '../../src/modules/catalog/repository';
import { createOrder } from '../../src/modules/orders/repository';
import { getOrCreateBillForSession, recordPayment, recordRefund } from '../../src/modules/bills/repository';
import { getFinancialReport } from '../../src/modules/reports/repository';
import { listAuditLogs } from '../../src/modules/audit/audit_logs/repository';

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
let adminAId: string;
let orderItemId: string;

beforeAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Reports Resto A', 'repa@test.com', 'rep-resto-a', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Reports Resto B', 'repb@test.com', 'rep-resto-b', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('repadmin@test.com', 'hash_falso', 'Admin Reportes')
       RETURNING id`
    );
    adminAId = userRes.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const table = await withAppTenant(restaurantAId, (c) =>
    createTableClient(c, { name: 'Mesa Rep 1', code: 'MR-01', capacity: 4 })
  );
  const session = await withAppTenant(restaurantAId, (c) =>
    openSession(c, { table_id: table.id, device_fingerprint: 'rep-dev-1' })
  );
  const product = await withAppTenant(restaurantAId, (c) =>
    createProduct(c, { name: 'Pozole Grande', price: 232.0, tax_rate: 0.16 })
  );

  // Pedido por 2 unidades = 464.00 (subtotal 400.00, IVA 64.00)
  const order = await withAppTenant(restaurantAId, (c) =>
    createOrder(c, {
      session_id: session.id,
      items: [{ product_id: product.id, quantity: 2 }],
      actor_user_id: adminAId,
    })
  );
  orderItemId = order.items![0].id;

  const bill = await withAppTenant(restaurantAId, (c) =>
    getOrCreateBillForSession(c, session.id, adminAId)
  );

  // Pago de 400.00 + 40.00 de propina
  const payRes = await withAppTenant(restaurantAId, (c) =>
    recordPayment(c, bill.id, {
      amount: 400,
      tip_amount: 40,
      method: 'cash',
      idempotency_key: 'idem-rep-001',
      processed_by: adminAId,
    })
  );

  // Devolución de 50.00
  await withAppTenant(restaurantAId, (c) =>
    recordRefund(c, payRes.payment.id, {
      amount: 50,
      reason: 'Ajuste en platillo',
      created_by: adminAId,
    })
  );
});

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM audit_logs WHERE restaurant_id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM restaurants WHERE id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM users WHERE id = $1`, [adminAId]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Sprint 7/8 — Reportes financieros (D11), auditoría y aislamiento RLS', () => {
  it('diferencia ventas, impuestos, cobros, propinas, devoluciones y omite utilidad sin costos (D11)', async () => {
    const report = await withAppTenant(restaurantAId, (c) => getFinancialReport(c));

    expect(report.registered_sales).toBe(464);
    expect(report.taxes).toBe(64);
    expect(report.collections).toBe(400);
    expect(report.tips_collected).toBe(40);
    expect(report.refunds).toBe(50);
    expect(report.net_collections).toBe(350);

    // Regla D11: sin cost_snapshot, NO inventar utilidad estimada
    expect(report.cost_analysis.has_sufficient_cost_data).toBe(false);
    expect(report.cost_analysis.estimated_profit).toBeNull();
    expect(report.cost_analysis.note).toMatch(/costos suficientes/i);
  });

  it('calcula utilidad estimada cuando todos los artículos vendidos tienen costo registrado (D11)', async () => {
    // Capturar costo unitario de 80.00 por unidad (2 unidades = 160.00)
    await adminPool.query(
      `UPDATE order_items SET cost_snapshot = 80.00 WHERE id = $1`,
      [orderItemId]
    );

    const report = await withAppTenant(restaurantAId, (c) => getFinancialReport(c));

    expect(report.cost_analysis.has_sufficient_cost_data).toBe(true);
    expect(report.cost_analysis.cost_coverage_ratio).toBe(1);
    expect(report.cost_analysis.total_cost).toBe(160);
    // net_collections (350) - total_cost (160) = 190
    expect(report.cost_analysis.estimated_profit).toBe(190);
  });

  it('consulta audit_logs propios y bloquea acceso cruzado en reportes y auditoría', async () => {
    const logsA = await withAppTenant(restaurantAId, (c) => listAuditLogs(c, { limit: 20 }));
    expect(logsA.length).toBeGreaterThanOrEqual(4);
    const actions = logsA.map((l) => l.action);
    expect(actions).toContain('order_created');
    expect(actions).toContain('payment_recorded');
    expect(actions).toContain('refund_recorded');

    // Restaurante B ve reporte en 0 y 0 logs de A
    const reportB = await withAppTenant(restaurantBId, (c) => getFinancialReport(c));
    expect(reportB.registered_sales).toBe(0);
    expect(reportB.collections).toBe(0);

    const logsB = await withAppTenant(restaurantBId, (c) => listAuditLogs(c));
    expect(logsB.length).toBe(0);
  });
});
