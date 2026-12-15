import { PoolClient } from 'pg';
import { withTransaction } from '../../../shared/db/connection';
import { NotFoundError, ValidationError } from '../../../shared/errors';

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  email_verified_at?: string;
}

export interface CreateUserInput {
  email: string;
  password_hash: string;
  full_name: string;
  phone?: string;
}

export async function createUser(input: CreateUserInput): Promise<User> {
  return withTransaction(async (client: PoolClient) => {
    // Verificar que el email no exista
    const existing = await client.query(
      'SELECT id FROM users WHERE email = $1',
      [input.email]
    );
    if (existing.rows.length > 0) {
      throw new ValidationError('El email ya está registrado');
    }

    const result = await client.query(
      `INSERT INTO users (email, password_hash, full_name, phone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, full_name, phone, email_verified_at`,
      [input.email, input.password_hash, input.full_name, input.phone || null]
    );
    return result.rows[0];
  });
}

export async function getUserById(client: PoolClient, id: string): Promise<User> {
  const result = await client.query(
    'SELECT id, email, full_name, phone, email_verified_at FROM users WHERE id = $1',
    [id]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError('Usuario no encontrado');
  }
  return result.rows[0];
}

export async function getUserByEmail(email: string): Promise<User | null> {
  return withTransaction(async (client: PoolClient) => {
    const result = await client.query(
      'SELECT id, email, full_name, phone, email_verified_at FROM users WHERE email = $1',
      [email]
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  });
}

export async function verifyEmail(client: PoolClient, userId: string): Promise<void> {
  const result = await client.query(
    `UPDATE users SET email_verified_at = NOW(), updated_at = NOW()
     WHERE id = $1
     RETURNING id`,
    [userId]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError('Usuario no encontrado');
  }
}

export default {
  createUser,
  getUserById,
  getUserByEmail,
  verifyEmail,
};
