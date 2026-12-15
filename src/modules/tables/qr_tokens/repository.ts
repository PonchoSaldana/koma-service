import { PoolClient } from 'pg';
import { withTenantContext, assertTenantContext, withTransaction } from '../../../shared/db/connection';
import { generateQrToken } from '../../../shared/auth/jwt';
import { NotFoundError, ValidationError, ConflictError } from '../../../shared/errors';

export interface QrToken {
  id: string;
  restaurant_id: string;
  table_id: string;
  token: string;
  active: boolean;
  expires_at: Date | null;
  revoked_at: Date | null;
  revoked_by: string | null;
  rotated_from: string | null;
  scan_count: number;
  last_scanned_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface CreateQrTokenInput {
  table_id: string;
  expires_at?: Date;
}

export interface RevokeQrTokenInput {
  revoked_by: string;
}

export async function createQrToken(input: CreateQrTokenInput): Promise<QrToken> {
  return withTransaction(async (client: PoolClient) => {
    const ctx = await assertTenantContext(client);
    if (!ctx) {
      throw new Error('Contexto de tenant no establecido');
    }

    const tableResult = await client.query(
      'SELECT id FROM tables WHERE id = $1 AND restaurant_id = $2',
      [input.table_id, ctx]
    );
    if (tableResult.rows.length === 0) {
      throw new NotFoundError('Mesa no encontrada');
    }

    await client.query(
      `UPDATE table_qr_tokens
       SET active = FALSE, updated_at = NOW()
       WHERE table_id = $1 AND active = TRUE`,
      [input.table_id]
    );

    const token = generateQrToken();

    const result = await client.query(
      `INSERT INTO table_qr_tokens (restaurant_id, table_id, token, active, expires_at)
       VALUES ($1, $2, $3, TRUE, $4)
       RETURNING id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
                rotated_from, scan_count, last_scanned_at, created_at, updated_at`,
      [ctx, input.table_id, token, input.expires_at || null]
    );
    return result.rows[0];
  });
}

export async function getQrTokenById(client: PoolClient, id: string): Promise<QrToken> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
            rotated_from, scan_count, last_scanned_at, created_at, updated_at
     FROM table_qr_tokens
     WHERE id = $1 AND restaurant_id = $2`,
    [id, ctx]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Token QR no encontrado');
  }

  return result.rows[0];
}

export async function getActiveQrTokenByTable(
  client: PoolClient,
  tableId: string
): Promise<QrToken | null> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
            rotated_from, scan_count, last_scanned_at, created_at, updated_at
     FROM table_qr_tokens
     WHERE table_id = $1 AND restaurant_id = $2 AND active = TRUE
     ORDER BY created_at DESC
     LIMIT 1`,
    [tableId, ctx]
  );

  return result.rows.length > 0 ? result.rows[0] : null;
}

export async function validateQrToken(token: string): Promise<QrToken> {
  return withTransaction(async (client: PoolClient) => {
    const ctx = await assertTenantContext(client);
    if (!ctx) {
      throw new Error('Contexto de tenant no establecido');
    }

    const qrResult = await client.query(
      `SELECT id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
              rotated_from, scan_count, last_scanned_at, created_at, updated_at
       FROM table_qr_tokens
       WHERE token = $1 AND restaurant_id = $2`,
      [token, ctx]
    );

    if (qrResult.rows.length === 0) {
      throw new NotFoundError('Token QR no válido');
    }

    const qr = qrResult.rows[0];

    if (!qr.active) {
      throw new ConflictError('El código QR ha sido desactivado');
    }

    if (qr.expires_at && new Date(qr.expires_at) < new Date()) {
      throw new ConflictError('El código QR ha expirado');
    }

    await client.query(
      `UPDATE table_qr_tokens
       SET scan_count = scan_count + 1, last_scanned_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [qr.id]
    );

    return qr;
  });
}

export async function revokeQrToken(
  client: PoolClient,
  id: string,
  input: RevokeQrTokenInput
): Promise<QrToken> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `UPDATE table_qr_tokens
     SET active = FALSE, revoked_at = NOW(), revoked_by = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
              rotated_from, scan_count, last_scanned_at, created_at, updated_at`,
    [input.revoked_by, id, ctx]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Token QR no encontrado');
  }

  return result.rows[0];
}

export async function regenerateQrToken(
  client: PoolClient,
  tableId: string
): Promise<QrToken> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  return withTransaction(async (client: PoolClient) => {
    const current = await getActiveQrTokenByTable(client, tableId);

    const token = generateQrToken();

    const result = await client.query(
      `INSERT INTO table_qr_tokens (restaurant_id, table_id, token, active, expires_at, rotated_from)
       VALUES ($1, $2, $3, TRUE, NULL, $4)
       RETURNING id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
                rotated_from, scan_count, last_scanned_at, created_at, updated_at`,
      [ctx, tableId, token, current?.id || null]
    );

    if (current) {
      await client.query(
        `UPDATE table_qr_tokens
         SET active = FALSE, updated_at = NOW()
         WHERE id = $1 AND restaurant_id = $2`,
        [current.id, ctx]
      );
    }

    return result.rows[0];
  });
}

export async function listQrTokens(client: PoolClient): Promise<QrToken[]> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const result = await client.query(
    `SELECT id, restaurant_id, table_id, token, active, expires_at, revoked_at, revoked_by,
            rotated_from, scan_count, last_scanned_at, created_at, updated_at
     FROM table_qr_tokens
     WHERE restaurant_id = $1
     ORDER BY created_at DESC`,
    [ctx]
  );
  return result.rows;
}

export default {
  createQrToken,
  getQrTokenById,
  getActiveQrTokenByTable,
  validateQrToken,
  revokeQrToken,
  regenerateQrToken,
  listQrTokens,
};
