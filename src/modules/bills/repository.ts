import { PoolClient } from 'pg';
import { assertTenantContext } from '../../shared/db/connection';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { closeSession } from '../tables/sessions/repository';

export type BillStatus = 'open' | 'partially_paid' | 'paid' | 'voided';
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'voucher' | 'other';

export interface BillItem {
  id: string;
  bill_id: string;
  order_item_id: string | null;
  product_name: string;
  unit_price: number;
  quantity: number;
  subtotal: number;
  tax_amount: number;
  created_at: Date;
  updated_at: Date;
}

export interface Bill {
  id: string;
  restaurant_id: string;
  session_id: string;
  status: BillStatus;
  opened_at: Date;
  closed_at: Date | null;
  subtotal: number;
  discount_total: number;
  tax_total: number;
  total_amount: number;
  amount_paid: number;
  amount_pending: number;
  closed_by: string | null;
  created_at: Date;
  updated_at: Date;
  items?: BillItem[];
  payments?: Payment[];
}

export interface Payment {
  id: string;
  restaurant_id: string;
  bill_id: string;
  amount: number;
  tip_amount: number;
  tip_percentage: number | null;
  method: PaymentMethod;
  received_by: string | null;
  status: string;
  idempotency_key: string;
  reference: string | null;
  processed_by: string;
  processed_at: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Refund {
  id: string;
  payment_id: string;
  amount: number;
  reason: string;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

export interface ParticipantSplit {
  id: string;
  restaurant_id: string;
  order_item_id: string;
  participant_id: string;
  quantity_assigned: number;
  created_at: Date;
  updated_at: Date;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function requireCtx(client: PoolClient): Promise<string> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }
  return ctx;
}

async function writeAudit(
  client: PoolClient,
  restaurantId: string,
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null
): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, old_values, new_values)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      restaurantId,
      userId,
      action,
      entityType,
      entityId,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
    ]
  );
}

async function syncBillTotalsFromSession(
  client: PoolClient,
  restaurantId: string,
  billId: string,
  sessionId: string
): Promise<void> {
  // Recalcular totales de pedidos no cancelados
  const ordersRes = await client.query(
    `SELECT
       COALESCE(SUM(subtotal), 0)::numeric(12,2) AS subtotal,
       COALESCE(SUM(tax_total), 0)::numeric(12,2) AS tax_total,
       COALESCE(SUM(discount_total), 0)::numeric(12,2) AS discount_total,
       COALESCE(SUM(total_amount), 0)::numeric(12,2) AS total_amount
     FROM orders
     WHERE restaurant_id = $1 AND session_id = $2 AND status <> 'cancelled'`,
    [restaurantId, sessionId]
  );
  const o = ordersRes.rows[0];

  // Recalcular pagos completados (solo consumo, sin propina per D5)
  const payRes = await client.query(
    `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS amount_paid
     FROM payments
     WHERE restaurant_id = $1 AND bill_id = $2 AND status = 'completed'`,
    [restaurantId, billId]
  );
  const amountPaid = round2(Number(payRes.rows[0].amount_paid));
  const totalAmount = round2(Number(o.total_amount));
  const amountPending = round2(Math.max(totalAmount - amountPaid, 0));

  let status: BillStatus = 'open';
  if (amountPaid > 0 && amountPending > 0) {
    status = 'partially_paid';
  } else if (totalAmount > 0 && amountPending === 0) {
    status = 'paid';
  }

  await client.query(
    `UPDATE bills
     SET subtotal = $1,
         tax_total = $2,
         discount_total = $3,
         total_amount = $4,
         amount_paid = $5,
         amount_pending = $6,
         status = CASE WHEN status = 'voided' THEN 'voided' ELSE $7 END,
         updated_at = NOW()
     WHERE id = $8 AND restaurant_id = $9`,
    [o.subtotal, o.tax_total, o.discount_total, totalAmount, amountPaid, amountPending, status, billId, restaurantId]
  );

  // Sincronizar también en table_sessions
  await client.query(
    `UPDATE table_sessions
     SET subtotal = $1,
         tax_total = $2,
         discount_total = $3,
         total_amount = $4,
         amount_paid = $5,
         amount_pending = $6,
         updated_at = NOW()
     WHERE id = $7 AND restaurant_id = $8`,
    [o.subtotal, o.tax_total, o.discount_total, totalAmount, amountPaid, amountPending, sessionId, restaurantId]
  );
}

/**
 * Obtiene o crea la cuenta (`bill`) consolidada de una sesión activa (HU-4.1).
 * Copia snapshots de `order_items` de pedidos no cancelados hacia `bill_items`.
 */
export async function getOrCreateBillForSession(
  client: PoolClient,
  sessionId: string,
  actorUserId: string | null = null
): Promise<Bill> {
  const ctx = await requireCtx(client);

  const sessionRes = await client.query(
    `SELECT id, status FROM table_sessions WHERE id = $1 AND restaurant_id = $2`,
    [sessionId, ctx]
  );
  if (sessionRes.rows.length === 0) {
    throw new NotFoundError('Sesión de mesa no encontrada');
  }

  const existingRes = await client.query(
    `SELECT id FROM bills WHERE restaurant_id = $1 AND session_id = $2 AND status <> 'voided' ORDER BY opened_at DESC LIMIT 1`,
    [ctx, sessionId]
  );

  let billId: string;
  if (existingRes.rows.length > 0) {
    billId = existingRes.rows[0].id;
  } else {
    const createRes = await client.query(
      `INSERT INTO bills (restaurant_id, session_id, status)
       VALUES ($1, $2, 'open')
       RETURNING id`,
      [ctx, sessionId]
    );
    billId = createRes.rows[0].id;
    await writeAudit(client, ctx, actorUserId, 'bill_opened', 'bill', billId, null, {
      session_id: sessionId,
    });
  }

  // Sincronizar artículos de pedidos activos (solo si no existen ya en bill_items)
  await client.query(
    `INSERT INTO bill_items (bill_id, order_item_id, product_name, unit_price, quantity, subtotal, tax_amount)
     SELECT
       $1,
       oi.id,
       oi.product_name,
       oi.unit_price,
       oi.quantity,
       ROUND(oi.unit_price * oi.quantity, 2),
       oi.tax_amount
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.restaurant_id = $2
       AND o.session_id = $3
       AND o.status <> 'cancelled'
       AND oi.status = 'active'
       AND NOT EXISTS (
         SELECT 1 FROM bill_items bi WHERE bi.bill_id = $1 AND bi.order_item_id = oi.id
       )`,
    [billId, ctx, sessionId]
  );

  await syncBillTotalsFromSession(client, ctx, billId, sessionId);
  return getBillById(client, billId);
}

/** Mantiene la cuenta consolidada al día si ya fue abierta para esta sesión. */
export async function refreshBillForSessionIfExists(
  client: PoolClient,
  sessionId: string
): Promise<Bill | null> {
  const ctx = await requireCtx(client);
  const result = await client.query(
    `SELECT id FROM bills
     WHERE restaurant_id = $1 AND session_id = $2 AND status <> 'voided'
     ORDER BY opened_at DESC LIMIT 1`,
    [ctx, sessionId]
  );
  if (!result.rows.length) return null;
  return getOrCreateBillForSession(client, sessionId);
}

export async function getBillById(client: PoolClient, billId: string): Promise<Bill> {
  const ctx = await requireCtx(client);

  const billRes = await client.query(
    `SELECT id, restaurant_id, session_id, status, opened_at, closed_at,
            subtotal, discount_total, tax_total, total_amount, amount_paid, amount_pending,
            closed_by, created_at, updated_at
     FROM bills
     WHERE id = $1 AND restaurant_id = $2`,
    [billId, ctx]
  );

  if (billRes.rows.length === 0) {
    throw new NotFoundError('Cuenta no encontrada');
  }

  const bill: Bill = billRes.rows[0];

  const [itemsRes, paymentsRes] = await Promise.all([
    client.query(
      `SELECT id, bill_id, order_item_id, product_name, unit_price, quantity, subtotal, tax_amount, created_at, updated_at
       FROM bill_items
       WHERE bill_id = $1
       ORDER BY created_at ASC`,
      [bill.id]
    ),
    client.query(
      `SELECT id, restaurant_id, bill_id, amount, tip_amount, tip_percentage, method,
              received_by, status, idempotency_key, reference, processed_by, processed_at, created_at, updated_at
       FROM payments
       WHERE bill_id = $1 AND restaurant_id = $2
       ORDER BY processed_at ASC`,
      [bill.id, ctx]
    ),
  ]);

  bill.items = itemsRes.rows;
  bill.payments = paymentsRes.rows;
  return bill;
}

/**
 * Registra un pago idempotente (D4) con propina opcional separada del consumo (D5).
 * Nunca almacena datos sensibles de tarjetas ni CVV.
 */
export async function recordPayment(
  client: PoolClient,
  billId: string,
  input: {
    amount: number;
    method: PaymentMethod;
    idempotency_key: string;
    processed_by: string;
    tip_amount?: number;
    tip_percentage?: number | null;
    received_by?: string | null;
    reference?: string | null;
  }
): Promise<{ payment: Payment; bill: Bill; idempotent_replay: boolean }> {
  const ctx = await requireCtx(client);

  if (!input.idempotency_key || input.idempotency_key.trim().length < 8) {
    throw new ValidationError('idempotency_key válida es obligatoria');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new ValidationError('El importe del pago debe ser mayor a 0');
  }

  // Idempotencia: si la llave ya existe, devolver el pago existente sin duplicar
  const existingPayRes = await client.query(
    `SELECT id, restaurant_id, bill_id, amount, tip_amount, tip_percentage, method,
            received_by, status, idempotency_key, reference, processed_by, processed_at, created_at, updated_at
     FROM payments
     WHERE restaurant_id = $1 AND idempotency_key = $2
     LIMIT 1`,
    [ctx, input.idempotency_key.trim()]
  );

  if (existingPayRes.rows.length > 0) {
    const bill = await getBillById(client, existingPayRes.rows[0].bill_id);
    return { payment: existingPayRes.rows[0], bill, idempotent_replay: true };
  }

  // Bloquear fila de la cuenta para evitar race conditions / doble cobro
  const billLockRes = await client.query(
    `SELECT id, session_id, status, total_amount, amount_paid, amount_pending
     FROM bills
     WHERE id = $1 AND restaurant_id = $2
     FOR UPDATE`,
    [billId, ctx]
  );

  if (billLockRes.rows.length === 0) {
    throw new NotFoundError('Cuenta no encontrada');
  }

  const billRow = billLockRes.rows[0];
  if (billRow.status === 'voided') {
    throw new ConflictError('No se pueden registrar pagos en una cuenta anulada');
  }
  if (billRow.status === 'paid' && Number(billRow.amount_pending) === 0) {
    throw new ConflictError('La cuenta ya está completamente pagada');
  }

  const amount = round2(input.amount);
  const amountPending = round2(Number(billRow.amount_pending));
  if (amount > amountPending) {
    throw new ConflictError(
      `El pago (${amount}) excede el saldo pendiente de la cuenta (${amountPending})`
    );
  }

  // Propina opcional separada del consumo (D5)
  let tipAmount = 0;
  let tipPercentage: number | null = null;
  if (input.tip_amount !== undefined && input.tip_amount > 0) {
    tipAmount = round2(input.tip_amount);
  } else if (input.tip_percentage !== undefined && input.tip_percentage !== null && input.tip_percentage > 0) {
    tipPercentage = input.tip_percentage;
    tipAmount = round2(amount * input.tip_percentage);
  }

  const insertRes = await client.query(
    `INSERT INTO payments (
       restaurant_id, bill_id, amount, tip_amount, tip_percentage, method,
       received_by, status, idempotency_key, reference, processed_by, processed_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', $8, $9, $10, NOW())
     RETURNING id, restaurant_id, bill_id, amount, tip_amount, tip_percentage, method,
               received_by, status, idempotency_key, reference, processed_by, processed_at, created_at, updated_at`,
    [
      ctx,
      billId,
      amount,
      tipAmount,
      tipPercentage,
      input.method,
      input.received_by ?? input.processed_by,
      input.idempotency_key.trim(),
      input.reference ?? null,
      input.processed_by,
    ]
  );

  const payment: Payment = insertRes.rows[0];
  await syncBillTotalsFromSession(client, ctx, billId, billRow.session_id);
  await writeAudit(client, ctx, input.processed_by, 'payment_recorded', 'payment', payment.id, null, {
    bill_id: billId,
    amount: payment.amount,
    tip_amount: payment.tip_amount,
    method: payment.method,
    idempotency_key: payment.idempotency_key,
  });

  const updatedBill = await getBillById(client, billId);
  return { payment, bill: updatedBill, idempotent_replay: false };
}

/**
 * Cierra una cuenta completamente pagada, cierra su table_session, revoca participantes
 * y libera la mesa manteniendo el QR permanente válido (D13).
 */
export async function closeBillAndSession(
  client: PoolClient,
  billId: string,
  closedBy: string
): Promise<Bill> {
  const ctx = await requireCtx(client);
  const bill = await getBillById(client, billId);

  if (bill.status === 'voided') {
    throw new ConflictError('No se puede cerrar una cuenta anulada');
  }
  if (bill.closed_at) {
    throw new ConflictError('La cuenta ya está cerrada');
  }

  await syncBillTotalsFromSession(client, ctx, bill.id, bill.session_id);
  const refreshed = await getBillById(client, bill.id);

  if (Number(refreshed.amount_pending) > 0) {
    throw new ConflictError(
      `No se puede cerrar la cuenta con saldo pendiente (${refreshed.amount_pending})`
    );
  }

  await client.query(
    `UPDATE bills
     SET status = 'paid', closed_at = NOW(), closed_by = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3`,
    [closedBy, bill.id, ctx]
  );

  // Cierra sesión, revoca participantes activos y libera la mesa (QR permanente intacto)
  await closeSession(client, bill.session_id, { closed_by: closedBy });

  await writeAudit(client, ctx, closedBy, 'bill_closed', 'bill', bill.id, { status: refreshed.status }, {
    status: 'paid',
    session_id: bill.session_id,
    total_amount: refreshed.total_amount,
  });

  return getBillById(client, bill.id);
}

/**
 * Asigna una cantidad de un order_item a un participante de la sesión (división de cuenta MVP, D12).
 * Garantiza que la suma de quantity_assigned NO exceda la cantidad total del order_item.
 */
export async function assignItemSplit(
  client: PoolClient,
  input: {
    order_item_id: string;
    participant_id: string;
    quantity_assigned: number;
    actor_user_id: string | null;
  }
): Promise<ParticipantSplit> {
  const ctx = await requireCtx(client);

  if (!Number.isFinite(input.quantity_assigned) || input.quantity_assigned <= 0) {
    throw new ValidationError('La cantidad asignada debe ser mayor a 0');
  }

  // Verificar order_item pertenece al tenant y obtener cantidad total + sesión
  const itemRes = await client.query(
    `SELECT oi.id, oi.quantity, o.session_id
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE oi.id = $1 AND o.restaurant_id = $2`,
    [input.order_item_id, ctx]
  );
  if (itemRes.rows.length === 0) {
    throw new NotFoundError('Artículo de pedido no encontrado');
  }
  const orderItem = itemRes.rows[0];

  // Verificar participante pertenece a la misma sesión y tenant
  const partRes = await client.query(
    `SELECT id, session_id FROM session_participants
     WHERE id = $1 AND restaurant_id = $2`,
    [input.participant_id, ctx]
  );
  if (partRes.rows.length === 0) {
    throw new NotFoundError('Participante no encontrado');
  }
  if (partRes.rows[0].session_id !== orderItem.session_id) {
    throw new ConflictError('El participante no pertenece a la sesión de este pedido');
  }

  // Calcular suma ya asignada a OTROS participantes
  const sumRes = await client.query(
    `SELECT COALESCE(SUM(quantity_assigned), 0)::numeric(10,2) AS assigned
     FROM order_item_participant_split
     WHERE restaurant_id = $1 AND order_item_id = $2 AND participant_id <> $3`,
    [ctx, input.order_item_id, input.participant_id]
  );
  const assignedOther = Number(sumRes.rows[0].assigned);
  const totalQty = Number(orderItem.quantity);

  if (round2(assignedOther + input.quantity_assigned) > totalQty) {
    throw new ConflictError(
      `La suma de asignaciones (${assignedOther + input.quantity_assigned}) excede la cantidad del artículo (${totalQty})`
    );
  }

  const upsertRes = await client.query(
    `INSERT INTO order_item_participant_split (restaurant_id, order_item_id, participant_id, quantity_assigned)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (order_item_id, participant_id)
     DO UPDATE SET quantity_assigned = EXCLUDED.quantity_assigned, updated_at = NOW()
     RETURNING id, restaurant_id, order_item_id, participant_id, quantity_assigned, created_at, updated_at`,
    [ctx, input.order_item_id, input.participant_id, round2(input.quantity_assigned)]
  );

  const split: ParticipantSplit = upsertRes.rows[0];
  await writeAudit(client, ctx, input.actor_user_id, 'bill_split_assigned', 'order_item_participant_split', split.id, null, {
    order_item_id: split.order_item_id,
    participant_id: split.participant_id,
    quantity_assigned: split.quantity_assigned,
  });

  return split;
}

export async function listSplitsBySession(client: PoolClient, sessionId: string): Promise<ParticipantSplit[]> {
  const ctx = await requireCtx(client);
  const res = await client.query(
    `SELECT s.id, s.restaurant_id, s.order_item_id, s.participant_id, s.quantity_assigned, s.created_at, s.updated_at
     FROM order_item_participant_split s
     JOIN session_participants p ON p.id = s.participant_id
     WHERE s.restaurant_id = $1 AND p.session_id = $2
     ORDER BY s.created_at ASC`,
    [ctx, sessionId]
  );
  return res.rows;
}

/**
 * Registra una devolución vinculada a un pago sin borrar historial financiero.
 */
export async function recordRefund(
  client: PoolClient,
  paymentId: string,
  input: { amount: number; reason: string; created_by: string }
): Promise<Refund> {
  const ctx = await requireCtx(client);

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new ValidationError('El importe del reembolso debe ser mayor a 0');
  }
  if (!input.reason || input.reason.trim().length < 3) {
    throw new ValidationError('El motivo del reembolso es obligatorio');
  }

  const payRes = await client.query(
    `SELECT id, amount, status FROM payments WHERE id = $1 AND restaurant_id = $2`,
    [paymentId, ctx]
  );
  if (payRes.rows.length === 0) {
    throw new NotFoundError('Pago no encontrado');
  }

  const refSumRes = await client.query(
    `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS refunded
     FROM refunds WHERE payment_id = $1`,
    [paymentId]
  );
  const alreadyRefunded = round2(Number(refSumRes.rows[0].refunded));
  const maxRefundable = round2(Number(payRes.rows[0].amount) - alreadyRefunded);

  if (round2(input.amount) > maxRefundable) {
    throw new ConflictError(`El reembolso excede el monto disponible del pago (${maxRefundable})`);
  }

  const res = await client.query(
    `INSERT INTO refunds (payment_id, amount, reason, created_by)
     VALUES ($1, $2, $3, $4)
     RETURNING id, payment_id, amount, reason, created_by, created_at, updated_at`,
    [paymentId, round2(input.amount), input.reason.trim(), input.created_by]
  );

  const refund: Refund = res.rows[0];
  await writeAudit(client, ctx, input.created_by, 'refund_recorded', 'refund', refund.id, null, {
    payment_id: paymentId,
    amount: refund.amount,
    reason: refund.reason,
  });

  return refund;
}
