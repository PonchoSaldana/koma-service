import { PoolClient } from 'pg';
import { assertTenantContext } from '../../../shared/db/connection';
import { NotFoundError, ConflictError } from '../../../shared/errors';

export interface SessionParticipant {
  id: string;
  restaurant_id: string;
  session_id: string;
  device_fingerprint: string;
  participant_name: string | null;
  joined_at: Date;
  last_activity_at: Date | null;
  is_active: boolean;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface RegisterParticipantInput {
  session_id: string;
  device_fingerprint: string;
  participant_name?: string;
}

export async function registerOrGetParticipant(
  client: PoolClient,
  input: RegisterParticipantInput
): Promise<SessionParticipant> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const sessionRes = await client.query(
    `SELECT id, status FROM table_sessions WHERE id = $1 AND restaurant_id = $2`,
    [input.session_id, ctx]
  );

  if (sessionRes.rows.length === 0) {
    throw new NotFoundError('Sesión no encontrada');
  }
  if (sessionRes.rows[0].status !== 'open') {
    throw new ConflictError('La sesión está cerrada y no acepta nuevos participantes');
  }

  const result = await client.query(
    `INSERT INTO session_participants (restaurant_id, session_id, device_fingerprint, participant_name, last_activity_at, is_active)
     VALUES ($1, $2, $3, $4, NOW(), TRUE)
     ON CONFLICT (session_id, device_fingerprint)
     DO UPDATE SET
       last_activity_at = NOW(),
       participant_name = COALESCE(EXCLUDED.participant_name, session_participants.participant_name),
       is_active = TRUE,
       revoked_at = NULL,
       updated_at = NOW()
     RETURNING id, restaurant_id, session_id, device_fingerprint, participant_name,
               joined_at, last_activity_at, is_active, revoked_at, created_at, updated_at`,
    [ctx, input.session_id, input.device_fingerprint, input.participant_name || null]
  );

  return result.rows[0];
}

export async function listActiveParticipants(
  client: PoolClient,
  sessionId: string
): Promise<SessionParticipant[]> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, session_id, device_fingerprint, participant_name,
            joined_at, last_activity_at, is_active, revoked_at, created_at, updated_at
     FROM session_participants
     WHERE restaurant_id = $1 AND session_id = $2 AND is_active = TRUE
     ORDER BY joined_at ASC`,
    [ctx, sessionId]
  );

  return result.rows;
}

export async function isParticipantActive(
  client: PoolClient,
  sessionId: string,
  deviceFingerprint: string
): Promise<boolean> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT 1
     FROM session_participants p
     JOIN table_sessions s ON s.id = p.session_id
     WHERE p.restaurant_id = $1
       AND p.session_id = $2
       AND p.device_fingerprint = $3
       AND p.is_active = TRUE
       AND s.status = 'open'
     LIMIT 1`,
    [ctx, sessionId, deviceFingerprint]
  );

  return result.rows.length > 0;
}

export async function revokeParticipantsBySession(
  client: PoolClient,
  sessionId: string
): Promise<number> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `UPDATE session_participants
     SET is_active = FALSE, revoked_at = NOW(), updated_at = NOW()
     WHERE restaurant_id = $1 AND session_id = $2 AND is_active = TRUE`,
    [ctx, sessionId]
  );

  return result.rowCount || 0;
}

export default {
  registerOrGetParticipant,
  listActiveParticipants,
  isParticipantActive,
  revokeParticipantsBySession,
};
