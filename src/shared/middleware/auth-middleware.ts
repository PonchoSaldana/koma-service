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

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new UnauthorizedError('Token de autenticación requerido');
  }
  return match[1];
}

export function requireStaffAuth(allowedRoles?: StaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req);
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
    const token = extractBearerToken(req);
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
