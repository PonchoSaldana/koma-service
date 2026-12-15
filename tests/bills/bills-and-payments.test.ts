import dotenv from 'dotenv';
import { Pool } from 'pg';
import { createTableClient } from '../../src/modules/tables/tables/repository';
import { createQrToken } from '../../src/modules/tables/qr_tokens/repository';
import { openSession } from '../../src/modules/tables/sessions/repository';
import { registerOrGetParticipant, isParticipantActive } from '../../src/modules/tables/participants/repository';
import { createProduct } from '../../src/modules/catalog/repository';
import { createOrder } from '../../src/modules/orders/repository';
import {
  assignItemSplit,
  closeBillAndSession,
  getBillById,
  getOrCreateBillForSession,
  listSplitsBySession,
  recordPayment,
  recordRefund,
} from '../../src/modules/bills/repository';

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
let cashierAId: string;
let tableAId: string;
let qrAId: string;
let sessionAId: string;
let participant1Id: string;
let participant2Id: string;
let orderItemId: string;
let billAId: string;
let payment1Id: string;

beforeAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Bills Resto A', 'billa@test.com', 'bill-resto-a', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Bills Resto B', 'billb@test.com', 'bill-resto-b', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('cashier@test.com', 'hash_falso', 'Cajero A')
       RETURNING id`
    );
    cashierAId = userRes.rows[0].id;
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const table = await withAppTenant(restaurantAId, (c) =>
    createTableClient(c, { name: 'Mesa Cuenta 1', code: 'MC-01', capacity: 4 })
  );
  tableAId = table.id;

  const qr = await withAppTenant(restaurantAId, (c) =>
    createQrToken(c, { table_id: tableAId })
  );
  qrAId = qr.id;

  const session = await withAppTenant(restaurantAId, (c) =>
    openSession(c, { table_id: tableAId, qr_token_id: qrAId, device_fingerprint: 'bill-dev-1' })
  );
  sessionAId = session.id;

  const p1 = await withAppTenant(restaurantAId, (c) =>
    registerOrGetParticipant(c, { session_id: sessionAId, device_fingerprint: 'bill-dev-1', participant_name: 'Carlos' })
  );
  const p2 = await withAppTenant(restaurantAId, (c) =>
    registerOrGetParticipant(c, { session_id: sessionAId, device_fingerprint: 'bill-dev-2', participant_name: 'Sofía' })
  );
  participant1Id = p1.id;
  participant2Id = p2.id;

  const product = await withAppTenant(restaurantAId, (c) =>
    createProduct(c, { name: 'Chilaquiles', price: 100.0, tax_rate: 0.16 })
  );

  const order = await withAppTenant(restaurantAId, (c) =>
    createOrder(c, {
      session_id: sessionAId,
      items: [{ product_id: product.id, quantity: 3 }], // total = 300.00
    })
  );
  orderItemId = order.items![0].id;
});

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM audit_logs WHERE restaurant_id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM restaurants WHERE id IN ($1, $2)`, [restaurantAId, restaurantBId]);
    await client.query(`DELETE FROM users WHERE id = $1`, [cashierAId]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Sprint 5/6 — Cuentas, pagos parciales idempotentes (D4), propinas (D5), división (D12) y cierre (D13)', () => {
  it('genera cuenta consolidada con snapshots de artículos', async () => {
    const bill = await withAppTenant(restaurantAId, (c) =>
      getOrCreateBillForSession(c, sessionAId, cashierAId)
    );
    billAId = bill.id;
    expect(bill.status).toBe('open');
    expect(Number(bill.total_amount)).toBe(300);
    expect(Number(bill.amount_pending)).toBe(300);
    expect(bill.items?.length).toBe(1);
  });

  it('divide artículo entre participantes (D12) y bloquea exceso de cantidad', async () => {
    await withAppTenant(restaurantAId, (c) =>
      assignItemSplit(c, {
        order_item_id: orderItemId,
        participant_id: participant1Id,
        quantity_assigned: 2,
        actor_user_id: cashierAId,
      })
    );
    await withAppTenant(restaurantAId, (c) =>
      assignItemSplit(c, {
        order_item_id: orderItemId,
        participant_id: participant2Id,
        quantity_assigned: 1,
        actor_user_id: cashierAId,
      })
    );

    const splits = await withAppTenant(restaurantAId, (c) =>
      listSplitsBySession(c, sessionAId)
    );
    expect(splits.length).toBe(2);

    // Exceder cantidad total (3) debe fallar
    await expect(
      withAppTenant(restaurantAId, (c) =>
        assignItemSplit(c, {
          order_item_id: orderItemId,
          participant_id: participant2Id,
          quantity_assigned: 2,
          actor_user_id: cashierAId,
        })
      )
    ).rejects.toThrow(/excede/i);
  });

  it('registra pago parcial en efectivo con propina fija separada (D4/D5) e idempotencia', async () => {
    const first = await withAppTenant(restaurantAId, (c) =>
      recordPayment(c, billAId, {
        amount: 200,
        method: 'cash',
        idempotency_key: 'idem-key-bill-a-001',
        tip_amount: 30,
        processed_by: cashierAId,
      })
    );
    payment1Id = first.payment.id;
    expect(first.idempotent_replay).toBe(false);
    expect(Number(first.payment.tip_amount)).toBe(30);
    expect(first.bill.status).toBe('partially_paid');
    expect(Number(first.bill.amount_paid)).toBe(200);
    expect(Number(first.bill.amount_pending)).toBe(100);

    // Replay con misma idempotency_key NO duplica el pago
    const replay = await withAppTenant(restaurantAId, (c) =>
      recordPayment(c, billAId, {
        amount: 200,
        method: 'cash',
        idempotency_key: 'idem-key-bill-a-001',
        tip_amount: 30,
        processed_by: cashierAId,
      })
    );
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.payment.id).toBe(payment1Id);
    expect(Number(replay.bill.amount_paid)).toBe(200);
  });

  it('bloquea cierre de cuenta con saldo pendiente (D13)', async () => {
    await expect(
      withAppTenant(restaurantAId, (c) => closeBillAndSession(c, billAId, cashierAId))
    ).rejects.toThrow(/saldo pendiente/i);
  });

  it('aislamiento RLS: restaurante B no puede leer ni cobrar cuenta de restaurante A', async () => {
    await expect(
      withAppTenant(restaurantBId, (c) => getBillById(c, billAId))
    ).rejects.toThrow();

    await expect(
      withAppTenant(restaurantBId, (c) =>
        recordPayment(c, billAId, {
          amount: 100,
          method: 'card',
          idempotency_key: 'idem-key-cross-001',
          processed_by: cashierAId,
        })
      )
    ).rejects.toThrow();
  });

  it('completa pago con tarjeta y propina %, registra reembolso auditado y cierra cuenta/sesión (D13)', async () => {
    const second = await withAppTenant(restaurantAId, (c) =>
      recordPayment(c, billAId, {
        amount: 100,
        method: 'card',
        idempotency_key: 'idem-key-bill-a-002',
        tip_percentage: 0.15,
        reference: 'TERM-8841',
        processed_by: cashierAId,
      })
    );
    expect(Number(second.payment.tip_amount)).toBe(15);
    expect(second.bill.status).toBe('paid');
    expect(Number(second.bill.amount_pending)).toBe(0);

    // Reembolso parcial auditado
    const refund = await withAppTenant(restaurantAId, (c) =>
      recordRefund(c, payment1Id, {
        amount: 50,
        reason: 'Cortesía por demora',
        created_by: cashierAId,
      })
    );
    expect(Number(refund.amount)).toBe(50);

    // Exceder el monto del pago debe fallar
    await expect(
      withAppTenant(restaurantAId, (c) =>
        recordRefund(c, payment1Id, {
          amount: 200,
          reason: 'Monto inválido',
          created_by: cashierAId,
        })
      )
    ).rejects.toThrow(/excede/i);

    // Cerrar cuenta y sesión
    const closed = await withAppTenant(restaurantAId, (c) =>
      closeBillAndSession(c, billAId, cashierAId)
    );
    expect(closed.closed_at).not.toBeNull();
    expect(closed.closed_by).toBe(cashierAId);

    // Participantes revocados
    const activeP1 = await withAppTenant(restaurantAId, (c) =>
      isParticipantActive(c, sessionAId, 'bill-dev-1')
    );
    expect(activeP1).toBe(false);

    // QR permanente sigue activo
    const qrCheck = await adminPool.query(
      `SELECT active FROM table_qr_tokens WHERE id = $1`,
      [qrAId]
    );
    expect(qrCheck.rows[0].active).toBe(true);
  });
});
