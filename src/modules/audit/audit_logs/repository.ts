import { PoolClient } from 'pg';
import { assertTenantContext } from '../../../shared/db/connection';

export interface AuditLogEntry {
  id: string;
  restaurant_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: Date;
}

export interface ListAuditLogsFilter {
  action?: string;
  entityType?: string;
  limit?: number;
}

export async function listAuditLogs(
  client: PoolClient,
  filter: ListAuditLogsFilter = {}
): Promise<AuditLogEntry[]> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }

  const conditions: string[] = ['restaurant_id = $1'];
  const values: unknown[] = [ctx];
  let idx = 2;

  if (filter.action) {
    conditions.push(`action = $${idx++}`);
    values.push(filter.action);
  }
  if (filter.entityType) {
    conditions.push(`entity_type = $${idx++}`);
    values.push(filter.entityType);
  }

  const limit = Math.min(Math.max(filter.limit || 50, 1), 200);
  values.push(limit);

  const res = await client.query(
    `SELECT id, restaurant_id, user_id, action, entity_type, entity_id, old_values, new_values, created_at
     FROM audit_logs
     WHERE ${conditions.join(' AND ')}
     ORDER BY created_at DESC
     LIMIT $${idx}`,
    values
  );

  return res.rows;
}
