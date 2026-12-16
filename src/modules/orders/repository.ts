import { PoolClient } from 'pg';
import { randomBytes } from 'crypto';
import { assertTenantContext } from '../../shared/db/connection';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'in_preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_description: string | null;
  unit_price: number;
  tax_rate: number;
  tax_amount: number;
  discount_amount: number;
  quantity: number;
  notes: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
}

export interface Order {
  id: string;
  restaurant_id: string;
  session_id: string;
  service_type: 'dine_in' | 'takeaway';
  waiter_id: string | null;
  approved_by: string | null;
  approved_at: Date | null;
  cancelled_by: string | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  status: OrderStatus;
  folio: string;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  total_amount: number;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  items?: OrderItem[];
}

export interface CreateOrderItemInput {
  product_id: string;
  quantity: number;
  notes?: string;
}

export interface CreateOrderInput {
  session_id: string;
  service_type?: 'dine_in' | 'takeaway';
  items: CreateOrderItemInput[];
  notes?: string;
  waiter_id?: string | null;
  actor_user_id?: string | null;
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['accepted', 'cancelled'],
  accepted: ['in_preparing', 'cancelled'],
  in_preparing: ['ready', 'cancelled'],
  ready: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

async function requireCtx(client: PoolClient): Promise<string> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }
  return ctx;
}

function generateFolio(): string {
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = randomBytes(2).toString('hex').toUpperCase();
  return `ORD-${ts}-${rand}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function writeAudit(
  client: PoolClient,
  restaurantId: string,
  userId: string | null,
  action: string,
  entityId: string,
  oldValues: Record<string, unknown> | null,
  newValues: Record<string, unknown> | null
): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, old_values, new_values)
     VALUES ($1, $2, $3, 'order', $4, $5, $6)`,
    [
      restaurantId,
      userId,
      action,
      entityId,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
    ]
  );
}

async function recalculateSessionTotals(client: PoolClient, restaurantId: string, sessionId: string): Promise<void> {
  const sumRes = await client.query(
    `SELECT
       COALESCE(SUM(subtotal), 0)::numeric(12,2) AS subtotal,
       COALESCE(SUM(tax_total), 0)::numeric(12,2) AS tax_total,
       COALESCE(SUM(discount_total), 0)::numeric(12,2) AS discount_total,
       COALESCE(SUM(total_amount), 0)::numeric(12,2) AS total_amount
     FROM orders
     WHERE restaurant_id = $1 AND session_id = $2 AND status <> 'cancelled'`,
    [restaurantId, sessionId]
  );

  const totals = sumRes.rows[0];
  await client.query(
    `UPDATE table_sessions
     SET subtotal = $1,
         tax_total = $2,
         discount_total = $3,
         total_amount = $4,
         amount_pending = GREATEST($4::numeric - amount_paid, 0),
         updated_at = NOW()
     WHERE id = $5 AND restaurant_id = $6`,
    [totals.subtotal, totals.tax_total, totals.discount_total, totals.total_amount, sessionId, restaurantId]
  );
}

/**
 * Crea un pedido en estado `pending` (D7) dentro de una sesión abierta,
 * guardando snapshots de nombre, descripción, precio e impuestos (D3).
 */
export async function createOrder(
  client: PoolClient,
  input: CreateOrderInput
): Promise<Order> {
  const ctx = await requireCtx(client);

  if (!input.items || input.items.length === 0) {
    throw new ValidationError('El pedido debe contener al menos un producto');
  }

  // Verificar que la sesión exista y esté abierta
  const sessionRes = await client.query(
    `SELECT id, status FROM table_sessions WHERE id = $1 AND restaurant_id = $2`,
    [input.session_id, ctx]
  );
  if (sessionRes.rows.length === 0) {
    throw new NotFoundError('Sesión de mesa no encontrada');
  }
  if (sessionRes.rows[0].status !== 'open') {
    throw new ConflictError('La sesión está cerrada y no acepta pedidos nuevos');
  }

  // Obtener configuración de impuestos (default: impuestos incluidos = true, D3)
  const settingsRes = await client.query(
    `SELECT tax_included_in_prices FROM restaurant_settings WHERE restaurant_id = $1 LIMIT 1`,
    [ctx]
  );
  const taxIncluded: boolean =
    settingsRes.rows.length > 0 ? Boolean(settingsRes.rows[0].tax_included_in_prices) : true;

  // Resolver snapshots de cada producto
  const snapshotItems: Array<{
    product_id: string;
    product_name: string;
    product_description: string | null;
    unit_price: number;
    tax_rate: number;
    tax_amount: number;
    line_subtotal: number;
    line_total: number;
    quantity: number;
    notes: string | null;
    cost_snapshot: number | null;
  }> = [];

  let orderSubtotal = 0;
  let orderTax = 0;
  let orderTotal = 0;

  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new ValidationError('La cantidad de cada producto debe ser un entero positivo');
    }

    const prodRes = await client.query(
      `SELECT p.id, p.name, p.description, p.price, p.tax_rate, p.is_available,
              (SELECT c.cost_amount
               FROM product_cost_history c
               WHERE c.restaurant_id = p.restaurant_id
                 AND c.product_id = p.id
                 AND c.effective_to IS NULL
               ORDER BY c.effective_from DESC
               LIMIT 1) AS current_cost
       FROM products p
       WHERE p.id = $1 AND p.restaurant_id = $2 AND p.is_active = TRUE`,
      [item.product_id, ctx]
    );
    if (prodRes.rows.length === 0) {
      throw new NotFoundError(`Producto no encontrado: ${item.product_id}`);
    }

    const product = prodRes.rows[0];
    if (!product.is_available) {
      throw new ConflictError(`El producto '${product.name}' no está disponible`);
    }

    const unitPrice = Number(product.price);
    const taxRate = Number(product.tax_rate);
    const gross = round2(unitPrice * item.quantity);

    let lineSubtotal: number;
    let taxAmount: number;
    let lineTotal: number;

    if (taxIncluded) {
      lineTotal = gross;
      lineSubtotal = round2(gross / (1 + taxRate));
      taxAmount = round2(lineTotal - lineSubtotal);
    } else {
      lineSubtotal = gross;
      taxAmount = round2(gross * taxRate);
      lineTotal = round2(lineSubtotal + taxAmount);
    }

    orderSubtotal = round2(orderSubtotal + lineSubtotal);
    orderTax = round2(orderTax + taxAmount);
    orderTotal = round2(orderTotal + lineTotal);

    snapshotItems.push({
      product_id: product.id,
      product_name: product.name,
      product_description: product.description,
      unit_price: unitPrice,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      line_subtotal: lineSubtotal,
      line_total: lineTotal,
      quantity: item.quantity,
      notes: item.notes ?? null,
      cost_snapshot: product.current_cost !== null && product.current_cost !== undefined ? Number(product.current_cost) : null,
    });
  }

  const folio = generateFolio();
  const orderRes = await client.query(
    `INSERT INTO orders (
       restaurant_id, session_id, service_type, waiter_id, status, folio,
       subtotal, tax_total, discount_total, total_amount, notes
     )
     VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, 0, $8, $9)
     RETURNING id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
               cancelled_by, cancelled_at, cancellation_reason, status, folio,
               subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at`,
    [
      ctx,
      input.session_id,
      input.service_type ?? 'dine_in',
      input.waiter_id ?? null,
      folio,
      orderSubtotal,
      orderTax,
      orderTotal,
      input.notes ?? null,
    ]
  );

  const order: Order = orderRes.rows[0];
  const createdItems: OrderItem[] = [];

  for (const s of snapshotItems) {
    const itemRes = await client.query(
      `INSERT INTO order_items (
         order_id, product_id, product_name, product_description,
         unit_price, tax_rate, tax_amount, discount_amount, quantity, cost_snapshot, notes, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, 'active')
       RETURNING id, order_id, product_id, product_name, product_description,
                 unit_price, tax_rate, tax_amount, discount_amount, quantity, cost_snapshot, notes, status, created_at, updated_at`,
      [
        order.id,
        s.product_id,
        s.product_name,
        s.product_description,
        s.unit_price,
        s.tax_rate,
        s.tax_amount,
        s.quantity,
        s.cost_snapshot,
        s.notes,
      ]
    );
    createdItems.push(itemRes.rows[0]);
  }

  order.items = createdItems;

  await recalculateSessionTotals(client, ctx, input.session_id);
  await writeAudit(client, ctx, input.actor_user_id ?? null, 'order_created', order.id, null, {
    folio: order.folio,
    status: order.status,
    total_amount: order.total_amount,
  });

  return order;
}

/** Reemplaza líneas y notas de un pedido mientras cocina aún no lo acepta. */
export async function updatePendingClientOrder(
  client: PoolClient,
  orderId: string,
  sessionId: string,
  input: { items: CreateOrderItemInput[]; notes?: string; service_type?: 'dine_in' | 'takeaway' }
): Promise<Order> {
  const ctx = await requireCtx(client);
  const orderRes = await client.query(
    `SELECT id, session_id, status FROM orders
     WHERE id = $1 AND restaurant_id = $2 FOR UPDATE`,
    [orderId, ctx]
  );
  const orderRow = orderRes.rows[0];
  if (!orderRow || orderRow.session_id !== sessionId) throw new NotFoundError('Pedido no encontrado');
  if (orderRow.status !== 'pending') throw new ConflictError('Solo puedes editar el pedido mientras cocina no lo haya aceptado');
  if (!input.items.length) throw new ValidationError('El pedido debe contener al menos un producto');

  const sessionRes = await client.query(
    `SELECT status FROM table_sessions WHERE id = $1 AND restaurant_id = $2 FOR UPDATE`,
    [sessionId, ctx]
  );
  if (sessionRes.rows[0]?.status !== 'open') throw new ConflictError('La sesión está cerrada y no permite editar pedidos');

  const itemIds = await client.query(`SELECT id FROM order_items WHERE order_id = $1`, [orderId]);
  if (itemIds.rows.length) {
    const billed = await client.query(
      `SELECT 1 FROM bill_items WHERE order_item_id = ANY($1::uuid[]) LIMIT 1`,
      [itemIds.rows.map((row: { id: string }) => row.id)]
    );
    if (billed.rows.length) throw new ConflictError('La cuenta ya fue solicitada; pide ayuda al mesero para corregirla');
  }

  const settingsRes = await client.query(
    `SELECT tax_included_in_prices FROM restaurant_settings WHERE restaurant_id = $1 LIMIT 1`, [ctx]
  );
  const taxIncluded = settingsRes.rows.length ? Boolean(settingsRes.rows[0].tax_included_in_prices) : true;
  let subtotal = 0;
  let taxTotal = 0;
  let total = 0;
  const snapshots: Array<{ product: any; quantity: number; notes: string | null; subtotal: number; tax: number; total: number }> = [];

  for (const item of input.items) {
    const result = await client.query(
      `SELECT p.id, p.name, p.description, p.price, p.tax_rate, p.is_available,
        (SELECT c.cost_amount FROM product_cost_history c
         WHERE c.restaurant_id = p.restaurant_id AND c.product_id = p.id AND c.effective_to IS NULL
         ORDER BY c.effective_from DESC LIMIT 1) AS current_cost
       FROM products p WHERE p.id = $1 AND p.restaurant_id = $2 AND p.is_active = TRUE`,
      [item.product_id, ctx]
    );
    const product = result.rows[0];
    if (!product) throw new NotFoundError('Uno de los productos ya no está disponible');
    if (!product.is_available) throw new ConflictError(`El producto '${product.name}' no está disponible`);
    const gross = round2(Number(product.price) * item.quantity);
    const rate = Number(product.tax_rate);
    const lineSubtotal = taxIncluded ? round2(gross / (1 + rate)) : gross;
    const lineTotal = taxIncluded ? gross : round2(gross * (1 + rate));
    const tax = round2(lineTotal - lineSubtotal);
    subtotal = round2(subtotal + lineSubtotal);
    taxTotal = round2(taxTotal + tax);
    total = round2(total + lineTotal);
    snapshots.push({ product, quantity: item.quantity, notes: item.notes ?? null, subtotal: lineSubtotal, tax, total: lineTotal });
  }

  await client.query(`DELETE FROM order_items WHERE order_id = $1`, [orderId]);
  for (const s of snapshots) {
    await client.query(
      `INSERT INTO order_items (order_id, product_id, product_name, product_description, unit_price, tax_rate, tax_amount, discount_amount, quantity, cost_snapshot, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, 'active')`,
      [orderId, s.product.id, s.product.name, s.product.description, s.product.price, s.product.tax_rate,
       s.tax, s.quantity, s.product.current_cost, s.notes]
    );
  }
  await client.query(
    `UPDATE orders SET subtotal = $1, tax_total = $2, total_amount = $3, notes = $4, service_type = $5, updated_at = NOW()
     WHERE id = $6 AND restaurant_id = $7 AND status = 'pending'`,
    [subtotal, taxTotal, total, input.notes ?? null, input.service_type ?? 'dine_in', orderId, ctx]
  );
  await recalculateSessionTotals(client, ctx, sessionId);
  await writeAudit(client, ctx, null, 'order_edited_before_acceptance', orderId, null, {
    status: 'pending', subtotal, tax_total: taxTotal, total_amount: total,
  });
  return getOrderById(client, orderId);
}

export async function getOrderById(client: PoolClient, orderId: string): Promise<Order> {
  const ctx = await requireCtx(client);
  const res = await client.query(
    `SELECT id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
            cancelled_by, cancelled_at, cancellation_reason, status, folio,
            subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at
     FROM orders
     WHERE id = $1 AND restaurant_id = $2`,
    [orderId, ctx]
  );

  if (res.rows.length === 0) {
    throw new NotFoundError('Pedido no encontrado');
  }

  const order: Order = res.rows[0];
  const itemsRes = await client.query(
    `SELECT id, order_id, product_id, product_name, product_description,
            unit_price, tax_rate, tax_amount, discount_amount, quantity, notes, status, created_at, updated_at
     FROM order_items
     WHERE order_id = $1
     ORDER BY created_at ASC`,
    [order.id]
  );
  order.items = itemsRes.rows;
  return order;
}

async function attachItems(client: PoolClient, orders: Order[]): Promise<Order[]> {
  if (orders.length === 0) return orders;
  const ids = orders.map((o) => o.id);
  const itemsRes = await client.query(
    `SELECT id, order_id, product_id, product_name, product_description,
            unit_price, tax_rate, tax_amount, discount_amount, quantity, notes, status, created_at, updated_at
     FROM order_items
     WHERE order_id = ANY($1::uuid[])
     ORDER BY created_at ASC`,
    [ids]
  );

  const byOrder = new Map<string, OrderItem[]>();
  for (const item of itemsRes.rows) {
    const arr = byOrder.get(item.order_id) || [];
    arr.push(item);
    byOrder.set(item.order_id, arr);
  }

  for (const order of orders) {
    order.items = byOrder.get(order.id) || [];
  }
  return orders;
}

export async function listOrdersBySession(client: PoolClient, sessionId: string): Promise<Order[]> {
  const ctx = await requireCtx(client);
  const res = await client.query(
    `SELECT id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
            cancelled_by, cancelled_at, cancellation_reason, status, folio,
            subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at
     FROM orders
     WHERE restaurant_id = $1 AND session_id = $2
     ORDER BY created_at DESC`,
    [ctx, sessionId]
  );
  return attachItems(client, res.rows);
}

export async function listOrdersForStaff(
  client: PoolClient,
  filter: { statuses?: OrderStatus[]; sessionId?: string } = {}
): Promise<Order[]> {
  const ctx = await requireCtx(client);
  const conditions: string[] = ['restaurant_id = $1'];
  const values: unknown[] = [ctx];
  let idx = 2;

  if (filter.statuses && filter.statuses.length > 0) {
    conditions.push(`status = ANY($${idx++}::text[])`);
    values.push(filter.statuses);
  }
  if (filter.sessionId) {
    conditions.push(`session_id = $${idx++}`);
    values.push(filter.sessionId);
  }

  const res = await client.query(
    `SELECT id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
            cancelled_by, cancelled_at, cancellation_reason, status, folio,
            subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at
     FROM orders
     WHERE ${conditions.join(' AND ')}
     ORDER BY created_at ASC`,
    values
  );

  return attachItems(client, res.rows);
}

/**
 * Cola de cocina: incluye pedidos nuevos para que cocina los acepte directamente.
 */
export async function listKitchenQueue(client: PoolClient): Promise<Order[]> {
  return listOrdersForStaff(client, {
    statuses: ['pending', 'accepted', 'in_preparing', 'ready'],
  });
}

export async function approveOrder(
  client: PoolClient,
  orderId: string,
  approvedBy: string
): Promise<Order> {
  const ctx = await requireCtx(client);
  const existing = await getOrderById(client, orderId);

  if (existing.status !== 'pending') {
    throw new ConflictError(`Solo se pueden aprobar pedidos en estado 'pending' (actual: ${existing.status})`);
  }

  const res = await client.query(
    `UPDATE orders
     SET status = 'accepted',
         approved_by = $1,
         approved_at = NOW(),
         updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
               cancelled_by, cancelled_at, cancellation_reason, status, folio,
               subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at`,
    [approvedBy, orderId, ctx]
  );

  const updated = res.rows[0];
  updated.items = existing.items;

  await writeAudit(
    client,
    ctx,
    approvedBy,
    'order_approved',
    orderId,
    { status: existing.status },
    { status: 'accepted', approved_by: approvedBy }
  );

  return updated;
}

export async function transitionOrderStatus(
  client: PoolClient,
  orderId: string,
  targetStatus: OrderStatus,
  actorUserId: string
): Promise<Order> {
  const ctx = await requireCtx(client);
  const existing = await getOrderById(client, orderId);

  if (targetStatus === 'accepted') {
    return approveOrder(client, orderId, actorUserId);
  }
  if (targetStatus === 'cancelled') {
    throw new ValidationError('Use el flujo de cancelación con motivo obligatorio');
  }

  const allowed = ALLOWED_TRANSITIONS[existing.status] || [];
  if (!allowed.includes(targetStatus)) {
    throw new ConflictError(`Transición no permitida: ${existing.status} → ${targetStatus}`);
  }

  const res = await client.query(
    `UPDATE orders
     SET status = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
               cancelled_by, cancelled_at, cancellation_reason, status, folio,
               subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at`,
    [targetStatus, orderId, ctx]
  );

  const updated = res.rows[0];
  updated.items = existing.items;

  await writeAudit(
    client,
    ctx,
    actorUserId,
    'order_status_changed',
    orderId,
    { status: existing.status },
    { status: targetStatus }
  );

  return updated;
}

/**
 * Cancela un pedido sin borrar historial (D6).
 * Si ya está en preparación o listo, requiere rol owner o admin.
 */
export async function cancelOrder(
  client: PoolClient,
  orderId: string,
  input: { cancelled_by: string; actor_role: string; reason: string }
): Promise<Order> {
  const ctx = await requireCtx(client);
  const existing = await getOrderById(client, orderId);

  if (!input.reason || input.reason.trim().length < 3) {
    throw new ValidationError('El motivo de cancelación es obligatorio');
  }

  if (existing.status === 'cancelled' || existing.status === 'delivered') {
    throw new ConflictError(`No se puede cancelar un pedido en estado '${existing.status}'`);
  }

  const requiresAdmin = existing.status === 'in_preparing' || existing.status === 'ready';
  if (requiresAdmin && !['restaurant_owner', 'restaurant_admin'].includes(input.actor_role)) {
    throw new ForbiddenError('Cancelar un pedido en preparación o listo requiere autorización de administrador');
  }

  const res = await client.query(
    `UPDATE orders
     SET status = 'cancelled',
         cancelled_by = $1,
         cancelled_at = NOW(),
         cancellation_reason = $2,
         updated_at = NOW()
     WHERE id = $3 AND restaurant_id = $4
     RETURNING id, restaurant_id, session_id, service_type, waiter_id, approved_by, approved_at,
               cancelled_by, cancelled_at, cancellation_reason, status, folio,
               subtotal, tax_total, discount_total, total_amount, notes, created_at, updated_at`,
    [input.cancelled_by, input.reason.trim(), orderId, ctx]
  );

  const updated = res.rows[0];
  updated.items = existing.items;

  await recalculateSessionTotals(client, ctx, existing.session_id);
  await writeAudit(
    client,
    ctx,
    input.cancelled_by,
    'order_cancelled',
    orderId,
    { status: existing.status },
    { status: 'cancelled', reason: input.reason.trim() }
  );

  return updated;
}
