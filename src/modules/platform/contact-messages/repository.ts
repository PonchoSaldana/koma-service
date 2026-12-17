import { query } from '../../../shared/db/connection';
import { AppError } from '../../../shared/errors';

function handleContactStorageError(error: unknown): never {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';

  if (code === '42883' || code === '42P01') {
    throw new AppError(
      'La bandeja de contacto aún no está instalada en esta base de datos. Aplica la migración 014_platform_contact_messages.sql.',
      503
    );
  }

  throw error;
}

export interface PlatformContactMessage {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  restaurant_name: string | null;
  message: string;
  status: 'new' | 'read' | 'closed';
  created_at: Date;
  updated_at: Date;
}

export async function submitContactMessage(input: {
  full_name: string;
  email: string;
  phone?: string;
  restaurant_name?: string;
  message: string;
}): Promise<{ id: string; created_at: Date }> {
  try {
    const result = await query(
      `SELECT id, created_at
       FROM app.submit_contact_message($1, $2, $3, $4, $5, TRUE)`,
      [input.full_name, input.email, input.phone || null, input.restaurant_name || null, input.message]
    );
    return result.rows[0];
  } catch (error) {
    return handleContactStorageError(error);
  }
}

export async function listPlatformContactMessages(actorUserId: string): Promise<PlatformContactMessage[]> {
  try {
    const result = await query(
      `SELECT id, full_name, email, phone, restaurant_name, message, status, created_at, updated_at
       FROM app.platform_list_contact_messages($1)`,
      [actorUserId]
    );
    return result.rows;
  } catch (error) {
    return handleContactStorageError(error);
  }
}

export async function updatePlatformContactMessage(
  messageId: string,
  status: 'new' | 'read' | 'closed',
  actorUserId: string
): Promise<{ id: string; status: string; updated_at: Date } | null> {
  try {
    const result = await query(
      `SELECT id, status, updated_at
       FROM app.platform_update_contact_message($1, $2, $3)`,
      [messageId, status, actorUserId]
    );
    return result.rows[0] || null;
  } catch (error) {
    return handleContactStorageError(error);
  }
}
