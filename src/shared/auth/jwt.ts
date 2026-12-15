import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';

export interface DeviceTokenPayload {
  restaurant_id: string;
  table_id: string;
  session_id: string;
  device_fingerprint: string;
}

export interface DeviceTokenOptions {
  expiresIn?: string | number;
}

export function generateDeviceToken(
  payload: DeviceTokenPayload,
  options: DeviceTokenOptions = {}
): string {
  const secretRaw = process.env.JWT_ACCESS_SECRET;
  if (!secretRaw || typeof secretRaw !== 'string') {
    throw new Error('JWT_ACCESS_SECRET no está configurada');
  }
  const secret: jwt.Secret = secretRaw;

  return jwt.sign(payload, secret, {
    expiresIn: (options.expiresIn || '15m') as jwt.SignOptions['expiresIn'],
    issuer: 'saas-restaurantes',
    audience: 'saas-restaurantes-client',
  });
}

export function verifyDeviceToken(token: string): DeviceTokenPayload {
  const secretRaw = process.env.JWT_ACCESS_SECRET;
  if (!secretRaw || typeof secretRaw !== 'string') {
    throw new Error('JWT_ACCESS_SECRET no está configurada');
  }
  const secret: jwt.Secret = secretRaw;

  const decoded = jwt.verify(token, secret, {
    issuer: 'saas-restaurantes',
    audience: 'saas-restaurantes-client',
  }) as DeviceTokenPayload & { exp?: number; iat?: number };

  return {
    restaurant_id: decoded.restaurant_id,
    table_id: decoded.table_id,
    session_id: decoded.session_id,
    device_fingerprint: decoded.device_fingerprint,
  };
}

export function generateQrToken(): string {
  const buf = randomBytes(32);
  return buf.toString('base64url');
}

export default {
  generateDeviceToken,
  verifyDeviceToken,
  generateQrToken,
};
