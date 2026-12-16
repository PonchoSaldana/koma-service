import { query } from '../../../shared/db/connection';
import { ConflictError, NotFoundError } from '../../../shared/errors';

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price_monthly_cents: number;
  currency: string;
  trial_days: number;
  is_active: boolean;
  max_tables: number | null;
  max_workers: number | null;
  max_products: number | null;
  features: Record<string, unknown>;
}

export async function listSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const res = await query(
    `SELECT id, code, name, description, price_monthly_cents, currency, trial_days,
            is_active, max_tables, max_workers, max_products, features
     FROM subscription_plans
     ORDER BY price_monthly_cents ASC`
  );
  return res.rows;
}

export async function createSubscriptionPlan(input: {
  code: string;
  name: string;
  description?: string;
  price_monthly_cents: number;
  currency?: string;
  trial_days?: number;
  max_tables?: number | null;
  max_workers?: number | null;
  max_products?: number | null;
  features?: Record<string, unknown>;
}): Promise<SubscriptionPlan> {
  const existing = await query(
    `SELECT id FROM subscription_plans WHERE code = $1 LIMIT 1`,
    [input.code]
  );
  if (existing.rows.length > 0) {
    throw new ConflictError(`Ya existe un plan con código '${input.code}'`);
  }

  const res = await query(
    `INSERT INTO subscription_plans (
       code, name, description, price_monthly_cents, currency, trial_days,
       is_active, max_tables, max_workers, max_products, features
     )
     VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8, $9, $10)
     RETURNING id, code, name, description, price_monthly_cents, currency, trial_days,
               is_active, max_tables, max_workers, max_products, features`,
    [
      input.code,
      input.name,
      input.description ?? null,
      input.price_monthly_cents,
      (input.currency || 'MXN').toUpperCase(),
      input.trial_days ?? 14,
      input.max_tables ?? null,
      input.max_workers ?? null,
      input.max_products ?? null,
      JSON.stringify(input.features ?? {}),
    ]
  );
  return res.rows[0];
}

export async function setRestaurantStatusAsPlatform(
  restaurantId: string,
  status: 'pending' | 'active' | 'suspended' | 'cancelled',
  actorUserId: string
): Promise<{ restaurant_id: string; status: string }> {
  const res = await query(
    `SELECT restaurant_id, status FROM app.platform_set_restaurant_status($1, $2, $3)`,
    [restaurantId, status, actorUserId]
  );
  if (res.rows.length === 0) {
    throw new NotFoundError('Restaurante no encontrado');
  }
  return res.rows[0];
}

export interface PlatformRestaurantRow {
  id: string;
  name: string;
  email: string;
  slug: string;
  status: string;
  currency: string;
  plan_name: string;
  subscription_status: string;
  created_at: Date;
}

export async function listPlatformRestaurants(): Promise<PlatformRestaurantRow[]> {
  const res = await query(`SELECT * FROM app.platform_list_restaurants()`);
  return res.rows;
}

export async function getPlatformAggregatedMetrics(): Promise<{
  total_restaurants: number;
  active_restaurants: number;
  pending_restaurants: number;
  suspended_restaurants: number;
  total_users: number;
}> {
  const res = await query(`SELECT * FROM app.platform_aggregated_metrics()`);
  const r = res.rows[0];
  return {
    total_restaurants: Number(r.total_restaurants),
    active_restaurants: Number(r.active_restaurants),
    pending_restaurants: Number(r.pending_restaurants),
    suspended_restaurants: Number(r.suspended_restaurants),
    total_users: Number(r.total_users),
  };
}
