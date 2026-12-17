import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { query } from '../../shared/db/connection';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';

export interface RegisterRestaurantInput {
  restaurant_name: string;
  restaurant_email?: string;
  address?: string;
  currency?: string;
  timezone?: string;
  owner_email: string;
  owner_password: string;
  owner_full_name: string;
  plan_code?: string;
}

export interface OnboardResult {
  restaurant_id: string;
  user_id: string;
  subscription_id: string;
  status: string;
  verification_token?: string;
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = randomBytes(3).toString('hex');
  return `${base || 'restaurante'}-${suffix}`;
}

export async function onboardRestaurant(
  input: RegisterRestaurantInput,
  initialStatus: 'pending' | 'active' = 'pending'
): Promise<OnboardResult> {
  const existingUser = await query(
    `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [input.owner_email]
  );
  if (existingUser.rows.length > 0) {
    throw new ConflictError('El correo del propietario ya está registrado');
  }

  const rounds = Math.max(parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10), 12);
  const passwordHash = await bcrypt.hash(input.owner_password, rounds);
  const slug = slugify(input.restaurant_name);
  const verificationToken =
    initialStatus === 'pending' ? randomBytes(32).toString('base64url') : null;

  const restaurantEmail = (input.restaurant_email || '').trim() || input.owner_email;

  const res = await query(
    `SELECT restaurant_id, user_id, subscription_id, status
     FROM app.onboard_restaurant($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      input.restaurant_name,
      slug,
      restaurantEmail.toLowerCase(),
      input.address || null,
      (input.currency || 'MXN').toUpperCase(),
      input.timezone || 'America/Mexico_City',
      input.owner_email.toLowerCase(),
      passwordHash,
      input.owner_full_name,
      verificationToken,
      initialStatus,
      input.plan_code || 'koma_mensual',
    ]
  );

  const row = res.rows[0];
  return {
    restaurant_id: row.restaurant_id,
    user_id: row.user_id,
    subscription_id: row.subscription_id,
    status: row.status,
    ...(verificationToken ? { verification_token: verificationToken } : {}),
  };
}

export async function createResendVerificationToken(
  email: string
): Promise<{ email: string; full_name: string; token: string } | null> {
  const userRes = await query(
    `SELECT id, email, full_name
     FROM users
     WHERE LOWER(email) = LOWER($1)
       AND email_verified_at IS NULL
       AND deleted_at IS NULL
     LIMIT 1`,
    [email.trim()]
  );
  if (!userRes.rows.length) return null;

  const user = userRes.rows[0];
  const membershipsRes = await query(
    `SELECT restaurant_id
     FROM app.get_user_memberships($1)
     WHERE role_name = 'restaurant_owner' AND restaurant_status = 'pending'
     ORDER BY restaurant_id
     LIMIT 1`,
    [user.id]
  );
  if (!membershipsRes.rows.length) return null;

  const token = randomBytes(32).toString('base64url');
  await query(
    `UPDATE email_verification_tokens
     SET used_at = NOW()
     WHERE user_id = $1 AND used_at IS NULL`,
    [user.id]
  );
  await query(
    `INSERT INTO email_verification_tokens (user_id, restaurant_id, token, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
    [user.id, membershipsRes.rows[0].restaurant_id, token]
  );

  return { email: user.email, full_name: user.full_name, token };
}

export async function verifyRestaurantEmail(
  token: string
): Promise<{ restaurant_id: string; user_id: string; verified: boolean }> {
  if (!token || token.trim().length < 16) {
    throw new ValidationError('Token de verificación inválido');
  }

  const res = await query(
    `SELECT restaurant_id, user_id, verified
     FROM app.verify_restaurant_email($1)`,
    [token.trim()]
  );

  if (res.rows.length === 0 || !res.rows[0].verified) {
    throw new NotFoundError('Token de verificación inválido, usado o expirado');
  }

  return res.rows[0];
}
