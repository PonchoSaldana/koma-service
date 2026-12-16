import dotenv from 'dotenv';
import { Pool } from 'pg';
import { onboardRestaurant, verifyRestaurantEmail } from '../../src/modules/onboarding/repository';
import { inviteWorker, listWorkers, updateWorkerMembership } from '../../src/modules/restaurant/memberships/repository';
import {
  createSubscriptionPlan,
  getPlatformAggregatedMetrics,
  listSubscriptionPlans,
  setRestaurantStatusAsPlatform,
} from '../../src/modules/platform/subscriptions/repository';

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

const createdRestaurantIds: string[] = [];
const createdUserEmails: string[] = [
  'onb-owner1@test.com',
  'onb-waiter1@test.com',
  'onb-kitchen1@test.com',
  'onb-owner2@test.com',
];
const customPlanCode = 'test-mini-2';

afterAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    if (createdRestaurantIds.length > 0) {
      await client.query(`DELETE FROM audit_logs WHERE restaurant_id = ANY($1::uuid[])`, [createdRestaurantIds]);
      await client.query(`DELETE FROM restaurants WHERE id = ANY($1::uuid[])`, [createdRestaurantIds]);
    }
    await client.query(`DELETE FROM users WHERE email = ANY($1::text[])`, [createdUserEmails]);
    await client.query(`DELETE FROM subscription_plans WHERE code = $1`, [customPlanCode]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Sprint 9 — Onboarding (D2), trabajadores (HU-1.3), planes y panel SaaS', () => {
  let rest1Id: string;
  let owner1Id: string;
  let verifToken: string;
  let rest2Id: string;
  let waiterMembershipId: string;

  it('self-registration crea restaurante pending, suscripción trial y token de verificación (D2)', async () => {
    process.env.DB_USER = process.env.DB_APP_USER || 'saas_app';
    process.env.DB_PASSWORD = process.env.DB_APP_PASSWORD || 'change_me_in_production';

    const result = await onboardRestaurant(
      {
        restaurant_name: 'Taquería El Sol',
        restaurant_email: 'contacto@elsol.test',
        owner_email: 'onb-owner1@test.com',
        owner_password: 'Password123!',
        owner_full_name: 'Juan Pérez',
      },
      'pending'
    );

    rest1Id = result.restaurant_id;
    owner1Id = result.user_id;
    verifToken = result.verification_token!;
    createdRestaurantIds.push(rest1Id);

    expect(result.status).toBe('pending');
    expect(verifToken).toBeDefined();
    expect(verifToken.length).toBeGreaterThanOrEqual(32);
  });

  it('verificación de email activa el restaurante y rechaza reutilizar el token (D2)', async () => {
    const verified = await verifyRestaurantEmail(verifToken);
    expect(verified.verified).toBe(true);
    expect(verified.restaurant_id).toBe(rest1Id);

    const restCheck = await adminPool.query(`SELECT status FROM restaurants WHERE id = $1`, [rest1Id]);
    expect(restCheck.rows[0].status).toBe('active');

    // Reutilizar el mismo token debe fallar
    await expect(verifyRestaurantEmail(verifToken)).rejects.toThrow();
  });

  it('rechaza registro duplicado con el mismo email de propietario', async () => {
    await expect(
      onboardRestaurant({
        restaurant_name: 'Otro Resto',
        restaurant_email: 'otro@test.com',
        owner_email: 'onb-owner1@test.com',
        owner_password: 'Password123!',
        owner_full_name: 'Duplicado',
      })
    ).rejects.toThrow(/registrado/i);
  });

  it('permite invitar y actualizar trabajadores dentro del restaurante y respeta aislamiento RLS', async () => {
    const waiter = await withAppTenant(rest1Id, (c) =>
      inviteWorker(c, {
        email: 'onb-waiter1@test.com',
        full_name: 'Mesero Uno',
        password: 'Password123!',
        role: 'waiter',
        invited_by: owner1Id,
      })
    );
    waiterMembershipId = waiter.membership_id;
    expect(waiter.role).toBe('waiter');

    const updated = await withAppTenant(rest1Id, (c) =>
      updateWorkerMembership(c, waiterMembershipId, {
        role: 'kitchen',
        updated_by: owner1Id,
      })
    );
    expect(updated.role).toBe('kitchen');

    const workers = await withAppTenant(rest1Id, (c) => listWorkers(c));
    expect(workers.length).toBe(2); // owner + worker
  });

  it('panel SaaS: crea plan con límite de trabajadores, alta manual, suspensión y métricas globales', async () => {
    const plans = await listSubscriptionPlans();
    expect(plans.some((p) => p.code === 'starter')).toBe(true);

    const miniPlan = await createSubscriptionPlan({
      code: customPlanCode,
      name: 'Mini 2 Workers',
      price_monthly_cents: 19900,
      max_workers: 1, // solo permite al owner, no permite invitar más trabajadores
    });
    expect(miniPlan.max_workers).toBe(1);

    const manual = await onboardRestaurant(
      {
        restaurant_name: 'Café Manual SaaS',
        restaurant_email: 'cafe@manual.test',
        owner_email: 'onb-owner2@test.com',
        owner_password: 'Password123!',
        owner_full_name: 'María López',
        plan_code: customPlanCode,
      },
      'active'
    );
    rest2Id = manual.restaurant_id;
    createdRestaurantIds.push(rest2Id);
    expect(manual.status).toBe('active');

    // Límite max_workers = 1 impide invitar otro trabajador
    await expect(
      withAppTenant(rest2Id, (c) =>
        inviteWorker(c, {
          email: 'onb-kitchen1@test.com',
          full_name: 'Cocinero Extra',
          password: 'Password123!',
          role: 'kitchen',
          invited_by: manual.user_id,
        })
      )
    ).rejects.toThrow(/límite/i);

    // Restaurante 2 no puede ver trabajadores del Restaurante 1
    const crossWorkers = await withAppTenant(rest2Id, (c) => listWorkers(c));
    expect(crossWorkers.every((w) => w.restaurant_id === rest2Id)).toBe(true);

    // Suspender restaurante desde panel SaaS
    const suspended = await setRestaurantStatusAsPlatform(rest2Id, 'suspended', owner1Id);
    expect(suspended.status).toBe('suspended');

    const metrics = await getPlatformAggregatedMetrics();
    expect(metrics.total_restaurants).toBeGreaterThanOrEqual(2);
    expect(metrics.suspended_restaurants).toBeGreaterThanOrEqual(1);
  });
});
