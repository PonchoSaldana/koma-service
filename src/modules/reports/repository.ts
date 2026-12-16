import { PoolClient } from 'pg';
import { assertTenantContext } from '../../shared/db/connection';

export interface FinancialReportFilter {
  from?: Date;
  to?: Date;
}

export interface SalesRecordRow {
  order_id: string;
  folio: string;
  table_name: string;
  order_status: string;
  subtotal: number;
  tax_total: number;
  total_amount: number;
  created_at: string;
}

export interface FinancialReport {
  period: {
    from: string | null;
    to: string | null;
  };
  registered_sales: number;
  discounts: number;
  taxes: number;
  collections: number;
  tips_collected: number;
  refunds: number;
  net_collections: number;
  orders_count: number;
  cancelled_orders_count: number;
  sales_records: SalesRecordRow[];
  cost_analysis: {
    total_cost: number;
    items_sold_count: number;
    items_with_cost_count: number;
    cost_coverage_ratio: number;
    has_sufficient_cost_data: boolean;
    estimated_profit: number | null;
    note: string;
  };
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

/**
 * Reporte financiero diferenciado por restaurante (D11, AGENTS.md regla 12).
 * Distingue ventas registradas, descuentos, impuestos, cobros, propinas, devoluciones,
 * costos y utilidad estimada (solo cuando hay cobertura suficiente de costos).
 */
export async function getFinancialReport(
  client: PoolClient,
  filter: FinancialReportFilter = {}
): Promise<FinancialReport> {
  const ctx = await requireCtx(client);

  const fromIso = filter.from ? filter.from.toISOString() : null;
  const toIso = filter.to ? filter.to.toISOString() : null;

  // 1. Ventas registradas, impuestos y descuentos de pedidos no cancelados
  const ordersRes = await client.query(
    `SELECT
       COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS orders_count,
       COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders_count,
       COALESCE(SUM(total_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS registered_sales,
       COALESCE(SUM(discount_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS discounts,
       COALESCE(SUM(tax_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS taxes
     FROM orders
     WHERE restaurant_id = $1
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR created_at <= $3::timestamptz)`,
    [ctx, fromIso, toIso]
  );

  // 2. Cobros efectivos y propinas (separadas del consumo, D5)
  const paymentsRes = await client.query(
    `SELECT
       COALESCE(SUM(amount), 0)::numeric(12,2) AS collections,
       COALESCE(SUM(tip_amount), 0)::numeric(12,2) AS tips_collected
     FROM payments
     WHERE restaurant_id = $1
       AND status = 'completed'
       AND ($2::timestamptz IS NULL OR processed_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR processed_at <= $3::timestamptz)`,
    [ctx, fromIso, toIso]
  );

  // 3. Devoluciones vinculadas a pagos del restaurante
  const refundsRes = await client.query(
    `SELECT COALESCE(SUM(r.amount), 0)::numeric(12,2) AS refunds
     FROM refunds r
     JOIN payments p ON p.id = r.payment_id
     WHERE p.restaurant_id = $1
       AND ($2::timestamptz IS NULL OR r.created_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR r.created_at <= $3::timestamptz)`,
    [ctx, fromIso, toIso]
  );

  // 4. Análisis de costos (order_items.cost_snapshot) para utilidad estimada (D11)
  const costsRes = await client.query(
    `SELECT
       COUNT(oi.id)::int AS items_sold_count,
       COUNT(oi.cost_snapshot)::int AS items_with_cost_count,
       COALESCE(SUM(COALESCE(oi.cost_snapshot, 0) * oi.quantity), 0)::numeric(12,2) AS total_cost
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.restaurant_id = $1
       AND o.status <> 'cancelled'
       AND oi.status = 'active'
       AND ($2::timestamptz IS NULL OR o.created_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR o.created_at <= $3::timestamptz)`,
    [ctx, fromIso, toIso]
  );

  // 5. Registro detallado de ventas del periodo (pedidos no cancelados con su mesa)
  const salesRes = await client.query(
    `SELECT
       o.id AS order_id,
       o.folio,
       COALESCE(t.name, 'Mesa') AS table_name,
       o.status AS order_status,
       o.subtotal::numeric(12,2) AS subtotal,
       o.tax_total::numeric(12,2) AS tax_total,
       o.total_amount::numeric(12,2) AS total_amount,
       o.created_at
     FROM orders o
     LEFT JOIN table_sessions ts ON ts.id = o.session_id
     LEFT JOIN tables t ON t.id = ts.table_id
     WHERE o.restaurant_id = $1
       AND o.status <> 'cancelled'
       AND ($2::timestamptz IS NULL OR o.created_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR o.created_at <= $3::timestamptz)
     ORDER BY o.created_at DESC
     LIMIT 200`,
    [ctx, fromIso, toIso]
  );

  const o = ordersRes.rows[0];
  const p = paymentsRes.rows[0];
  const r = refundsRes.rows[0];
  const c = costsRes.rows[0];

  const registeredSales = round2(Number(o.registered_sales));
  const discounts = round2(Number(o.discounts));
  const taxes = round2(Number(o.taxes));
  const collections = round2(Number(p.collections));
  const tipsCollected = round2(Number(p.tips_collected));
  const refunds = round2(Number(r.refunds));
  const netCollections = round2(collections - refunds);

  const itemsSoldCount = Number(c.items_sold_count);
  const itemsWithCostCount = Number(c.items_with_cost_count);
  const totalCost = round2(Number(c.total_cost));
  const costCoverageRatio =
    itemsSoldCount > 0 ? round2(itemsWithCostCount / itemsSoldCount) : 0;

  // Regla D11: solo mostrar utilidad estimada cuando todos los artículos vendidos tienen costo registrado
  const hasSufficientCostData =
    itemsSoldCount > 0 && itemsWithCostCount === itemsSoldCount;

  const estimatedProfit = hasSufficientCostData
    ? round2(netCollections - totalCost)
    : null;

  const note =
    itemsSoldCount === 0
      ? 'Sin ventas registradas en el periodo.'
      : hasSufficientCostData
        ? 'Utilidad estimada operativa (cobros netos menos costos registrados); no constituye resultado contable definitivo.'
        : 'No hay datos de costos suficientes para calcular utilidad estimada.';

  return {
    period: { from: fromIso, to: toIso },
    registered_sales: registeredSales,
    discounts,
    taxes,
    collections,
    tips_collected: tipsCollected,
    refunds,
    net_collections: netCollections,
    orders_count: Number(o.orders_count),
    cancelled_orders_count: Number(o.cancelled_orders_count),
    sales_records: salesRes.rows.map((row) => ({
      order_id: row.order_id,
      folio: row.folio,
      table_name: row.table_name,
      order_status: row.order_status,
      subtotal: round2(Number(row.subtotal)),
      tax_total: round2(Number(row.tax_total)),
      total_amount: round2(Number(row.total_amount)),
      created_at: row.created_at,
    })),
    cost_analysis: {
      total_cost: totalCost,
      items_sold_count: itemsSoldCount,
      items_with_cost_count: itemsWithCostCount,
      cost_coverage_ratio: costCoverageRatio,
      has_sufficient_cost_data: hasSufficientCostData,
      estimated_profit: estimatedProfit,
      note,
    },
  };
}
