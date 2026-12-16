import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors';
import { verifyStaffToken, StaffRole, StaffTokenPayload } from '../auth/staff-jwt';
import { verifyDeviceToken, DeviceTokenPayload } from '../auth/jwt';

declare global {
  namespace Express {
    interface Request {
      staffContext?: StaffTokenPayload;
      clientContext?: DeviceTokenPayload;
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) {
      try {
        cookies[name] = decodeURIComponent(val);
      } catch {
        cookies[name] = val;
      }
    }
  }
  return cookies;
}

function extractToken(req: Request, cookieName: string): string {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (match) {
    return match[1];
  }

  const cookies = parseCookies(req.headers.cookie);
  if (cookies[cookieName]) {
    return cookies[cookieName];
  }

  throw new UnauthorizedError('Token de autenticación requerido');
}

export function requireStaffAuth(allowedRoles?: StaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractToken(req, 'staff_token');
      let payload: StaffTokenPayload;
      try {
        payload = verifyStaffToken(token);
      } catch {
        throw new UnauthorizedError('Token de personal inválido o expirado');
      }

      if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(payload.role)) {
        throw new ForbiddenError('No tienes permisos para realizar esta acción');
      }

      req.staffContext = payload;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireClientAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractToken(req, 'device_token');
    try {
      req.clientContext = verifyDeviceToken(token);
    } catch {
      throw new UnauthorizedError('Device token inválido o expirado');
    }
    next();
  } catch (error) {
    next(error);
  }
}
