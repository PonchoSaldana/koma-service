import jwt from 'jsonwebtoken';

export type StaffRole =
  | 'platform_admin'
  | 'restaurant_owner'
  | 'restaurant_admin'
  | 'waiter'
  | 'kitchen';

export interface StaffTokenPayload {
  user_id: string;
  restaurant_id: string;
  role: StaffRole;
  email: string;
}

export interface StaffTokenOptions {
  expiresIn?: string | number;
}

function getJwtSecret(): jwt.Secret {
  const secretRaw = process.env.JWT_ACCESS_SECRET;
  if (!secretRaw || typeof secretRaw !== 'string') {
    throw new Error('JWT_ACCESS_SECRET no está configurada');
  }
  return secretRaw;
}

export function generateStaffToken(
  payload: StaffTokenPayload,
  options: StaffTokenOptions = {}
): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: (options.expiresIn || process.env.JWT_ACCESS_EXPIRES_IN || '15m') as jwt.SignOptions['expiresIn'],
    issuer: 'saas-restaurantes',
    audience: 'saas-restaurantes-staff',
  });
}

export function verifyStaffToken(token: string): StaffTokenPayload {
  const decoded = jwt.verify(token, getJwtSecret(), {
    issuer: 'saas-restaurantes',
    audience: 'saas-restaurantes-staff',
  }) as StaffTokenPayload;

  return {
    user_id: decoded.user_id,
    restaurant_id: decoded.restaurant_id,
    role: decoded.role,
    email: decoded.email,
  };
}
