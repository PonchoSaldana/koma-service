import dotenv from 'dotenv';
import { Pool } from 'pg';
import {
  createTableClient,
  getTableById,
} from '../../src/modules/tables/tables/repository';
import {
  createQrToken,
  regenerateQrToken,
  revokeQrToken,
  validateQrToken,
} from '../../src/modules/tables/qr_tokens/repository';
import {
  openSession,
  closeSession,
  updateSessionTotals,
} from '../../src/modules/tables/sessions/repository';
import {
  registerOrGetParticipant,
  listActiveParticipants,
  isParticipantActive,
} from '../../src/modules/tables/participants/repository';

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
let userAId: string;
let tableAId: string;
let tableBId: string;
let qrTokenA1: { id: string; token: string };
let qrTokenA2: { id: string; token: string };
let firstSessionId: string;

beforeAll(async () => {
  const client = await adminPool.connect();
  try {
    await client.query('BEGIN');
    const resA = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Sprint2 Resto A', 's2a@test.com', 's2-resto-a', 'active')
       RETURNING id`
    );
    restaurantAId = resA.rows[0].id;

    const resB = await client.query(
      `INSERT INTO restaurants (name, email, slug, status)
       VALUES ('Sprint2 Resto B', 's2b@test.com', 's2-resto-b', 'active')
       RETURNING id`
    );
    restaurantBId = resB.rows[0].id;

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ('s2owner@test.com', 'hash_falso', 'Owner S2')
       RETURNING id`
    );
    userAId = userRes.rows[0].id;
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
    await client.query(`DELETE FROM users WHERE id = $1`, [userAId]);
    await client.query('COMMIT');
  } finally {
    client.release();
    await appPool.end();
    await adminPool.end();
  }
});

describe('Sprint 2 — Mesas, QR, sesiones y múltiples participantes (D12/D13)', () => {
  it('permite crear mesas en restaurantes aislados con el mismo código interno', async () => {
    const tA = await withAppTenant(restaurantAId, (client) =>
      createTableClient(client, { name: 'Mesa Terraza 1', code: 'T-01', capacity: 4 })
    );
    const tB = await withAppTenant(restaurantBId, (client) =>
      createTableClient(client, { name: 'Mesa Salón 1', code: 'T-01', capacity: 2 })
    );

    tableAId = tA.id;
    tableBId = tB.id;
    expect(tA.restaurant_id).toBe(restaurantAId);
    expect(tB.restaurant_id).toBe(restaurantBId);
  });

  it('impide duplicar código de mesa en el mismo restaurante', async () => {
    await expect(
      withAppTenant(restaurantAId, (client) =>
        createTableClient(client, { name: 'Duplicada', code: 'T-01' })
      )
    ).rejects.toThrow();
  });

  it('genera token QR de alta entropía, rota manteniendo cadena rotated_from y revoca', async () => {
    qrTokenA1 = await withAppTenant(restaurantAId, (client) =>
      createQrToken(client, { table_id: tableAId })
    );
    expect(qrTokenA1.token.length).toBeGreaterThanOrEqual(32);

    const rotated = await withAppTenant(restaurantAId, (client) =>
      regenerateQrToken(client, tableAId)
    );
    qrTokenA2 = rotated;
    expect(rotated.rotated_from).toBe(qrTokenA1.id);
    expect(rotated.token).not.toBe(qrTokenA1.token);

    // El token antiguo queda inactivo
    await expect(
      withAppTenant(restaurantAId, (client) => validateQrToken(client, qrTokenA1.token))
    ).rejects.toThrow();

    // El nuevo token funciona y resuelve por app.resolve_qr_token() como saas_app sin contexto
    const resolved = await appPool.query(`SELECT * FROM app.resolve_qr_token($1)`, [qrTokenA2.token]);
    expect(resolved.rows.length).toBe(1);
    expect(resolved.rows[0].restaurant_id).toBe(restaurantAId);
    expect(resolved.rows[0].table_id).toBe(tableAId);
    expect(resolved.rows[0].active).toBe(true);
  });

  it('abre una sola sesión activa y asocia múltiples participantes (D13)', async () => {
    const s1 = await withAppTenant(restaurantAId, (client) =>
      openSession(client, { table_id: tableAId, qr_token_id: qrTokenA2.id, device_fingerprint: 'device-1111' })
    );
    const s2 = await withAppTenant(restaurantAId, (client) =>
      openSession(client, { table_id: tableAId, qr_token_id: qrTokenA2.id, device_fingerprint: 'device-2222' })
    );

    expect(s2.id).toBe(s1.id);
    firstSessionId = s1.id;

    await withAppTenant(restaurantAId, async (client) => {
      await registerOrGetParticipant(client, {
        session_id: s1.id,
        device_fingerprint: 'device-1111',
        participant_name: 'Ana',
      });
      await registerOrGetParticipant(client, {
        session_id: s1.id,
        device_fingerprint: 'device-2222',
        participant_name: 'Luis',
      });
      const active = await listActiveParticipants(client, s1.id);
      expect(active.length).toBe(2);
    });

    // Aislamiento RLS: restaurante B NO ve participantes de restaurante A
    const cross = await withAppTenant(restaurantBId, (client) =>
      listActiveParticipants(client, s1.id)
    );
    expect(cross.length).toBe(0);
  });

  it('impide cerrar sesión con saldo pendiente (D13)', async () => {
    await withAppTenant(restaurantAId, (client) =>
      updateSessionTotals(client, firstSessionId, { total_amount: 350, amount_pending: 350 })
    );

    await expect(
      withAppTenant(restaurantAId, (client) =>
        closeSession(client, firstSessionId, { closed_by: userAId })
      )
    ).rejects.toThrow(/saldo pendiente/i);
  });

  it('cierra sesión pagada, revoca participantes, libera mesa y conserva QR permanente activo (D13)', async () => {
    await withAppTenant(restaurantAId, (client) =>
      updateSessionTotals(client, firstSessionId, { amount_paid: 350, amount_pending: 0 })
    );

    const closed = await withAppTenant(restaurantAId, (client) =>
      closeSession(client, firstSessionId, { closed_by: userAId })
    );
    expect(closed.status).toBe('closed');

    // Participantes revocados
    const stillActive = await withAppTenant(restaurantAId, (client) =>
      isParticipantActive(client, firstSessionId, 'device-1111')
    );
    expect(stillActive).toBe(false);

    // Mesa liberada
    const tableCheck = await appPool.query('SELECT current_session_id FROM tables WHERE id = $1', [tableAId]);
    expect(tableCheck.rows.length).toBe(0); // sin contexto RLS devuelve 0 filas

    const tableInTenant = await withAppTenant(restaurantAId, async (client) => {
      const r = await client.query('SELECT current_session_id FROM tables WHERE id = $1', [tableAId]);
      return r.rows[0];
    });
    expect(tableInTenant.current_session_id).toBeNull();

    // El mismo QR permanente sigue activo y abre una NUEVA sesión
    const newSession = await withAppTenant(restaurantAId, (client) =>
      openSession(client, { table_id: tableAId, qr_token_id: qrTokenA2.id, device_fingerprint: 'device-3333' })
    );
    expect(newSession.id).not.toBe(firstSessionId);
    expect(newSession.status).toBe('open');
  });

  it('revocación explícita de QR impide futuros escaneos', async () => {
    const revoked = await withAppTenant(restaurantAId, (client) =>
      revokeQrToken(client, qrTokenA2.id, { revoked_by: userAId })
    );
    expect(revoked.active).toBe(false);

    const resolved = await appPool.query(`SELECT * FROM app.resolve_qr_token($1)`, [qrTokenA2.token]);
    expect(resolved.rows[0].active).toBe(false);
  });

  it('FORCE RLS activo en session_participants y order_item_participant_split', async () => {
    const result = await adminPool.query(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname IN ('session_participants', 'order_item_participant_split')
       ORDER BY c.relname`
    );
    expect(result.rows.length).toBe(2);
    for (const row of result.rows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });
});
