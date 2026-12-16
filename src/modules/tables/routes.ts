import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { createRateLimiter } from '../../shared/middleware/rate-limit';
import { parseUuid } from '../../shared/validation/uuid';
import { generateDeviceToken, verifyDeviceToken } from '../../shared/auth/jwt';
import { UnauthorizedError, ValidationError } from '../../shared/errors';
import {
  createQrToken,
  getActiveQrTokenByTable,
  regenerateQrToken,
  resolveQrTokenPublic,
  revokeQrToken,
  validateQrToken,
} from './qr_tokens/repository';
import { createTableClient, deleteTable, listTables, updateTable } from './tables/repository';
import { openSession, getSessionById } from './sessions/repository';
import {
  registerOrGetParticipant,
  isParticipantActive,
  listActiveParticipants,
} from './participants/repository';

const scanQrBodySchema = z.object({
  device_fingerprint: z.string().min(8).max(255).optional(),
  participant_name: z.string().trim().min(1).max(100).optional(),
});

const qrScanLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: parseInt(process.env.RATE_LIMIT_QR_MAX || '60', 10),
  keyPrefix: 'public_qr_scan',
});

export const tablesRouter = Router();

/**
 * POST /api/public/qr/:token/scan
 * Escaneo público de QR por mesa (HU-2.2, HU-2.5, D13):
 * - Resuelve restaurante y mesa únicamente desde el token opaco.
 * - Reutiliza la sesión abierta o crea una nueva (máximo 1 activa por mesa).
 * - Registra al dispositivo como participante de la sesión.
 * - Emite un device-session JWT de corta vida.
 */
tablesRouter.post(
  '/api/public/qr/:token/scan',
  qrScanLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const token = String(req.params.token || '').trim();
      if (token.length < 16) {
        throw new ValidationError('Token QR inválido');
      }

      const parsed = scanQrBodySchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new ValidationError('Datos de escaneo inválidos');
      }

      const deviceFingerprint = parsed.data.device_fingerprint || randomUUID();
      const participantName = parsed.data.participant_name;

      // Resolver restaurante/mesa sin exponer lectura cruzada a saas_app
      const resolved = await resolveQrTokenPublic(token);

      const result = await runWithRestaurant(resolved.restaurant_id, async (client) => {
        await validateQrToken(client, token);

        const session = await openSession(client, {
          table_id: resolved.table_id,
          qr_token_id: resolved.qr_token_id,
          device_fingerprint: deviceFingerprint,
        });

        const participant = await registerOrGetParticipant(client, {
          session_id: session.id,
          device_fingerprint: deviceFingerprint,
          participant_name: participantName,
        });

        return { session, participant };
      });

      const deviceToken = generateDeviceToken({
        restaurant_id: resolved.restaurant_id,
        table_id: resolved.table_id,
        session_id: result.session.id,
        device_fingerprint: deviceFingerprint,
      });

      res.cookie('device_token', deviceToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 15 * 60 * 1000,
        path: '/',
      });

      res.status(200).json({
        device_token: deviceToken,
        table: {
          id: resolved.table_id,
          name: resolved.table_name,
        },
        session: {
          id: result.session.id,
          status: result.session.status,
          opened_at: result.session.opened_at,
          amount_pending: result.session.amount_pending,
        },
        participant: {
          id: result.participant.id,
          name: result.participant.participant_name,
          device_fingerprint: deviceFingerprint,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/client/session
 * Consulta la sesión activa del cliente usando su device-session JWT.
 * Rechaza tokens de sesiones cerradas o participantes revocados (D13).
 */
tablesRouter.get(
  '/api/client/session',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization || '';
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      if (!match) {
        throw new UnauthorizedError('Device token requerido');
      }

      let payload;
      try {
        payload = verifyDeviceToken(match[1]);
      } catch {
        throw new UnauthorizedError('Device token inválido o expirado');
      }

      const data = await runWithRestaurant(payload.restaurant_id, async (client) => {
        const active = await isParticipantActive(
          client,
          payload.session_id,
          payload.device_fingerprint
        );
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }

        const session = await getSessionById(client, payload.session_id);
        const participants = await listActiveParticipants(client, payload.session_id);

        return { session, participants };
      });

      res.status(200).json({
        session: {
          id: data.session.id,
          table_id: data.session.table_id,
          status: data.session.status,
          opened_at: data.session.opened_at,
          subtotal: data.session.subtotal,
          tax_total: data.session.tax_total,
          discount_total: data.session.discount_total,
          total_amount: data.session.total_amount,
          amount_paid: data.session.amount_paid,
          amount_pending: data.session.amount_pending,
        },
        participants_count: data.participants.length,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Operación y administración de mesas y QR (HU-2.1, HU-2.4)
// ============================================================

const createTableSchema = z.object({
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  capacity: z.number().int().positive().optional(),
});

const updateTableSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  code: z.string().trim().min(1).max(50).optional(),
  capacity: z.number().int().positive().optional(),
  status: z.enum(['active', 'inactive', 'maintenance']).optional(),
});

tablesRouter.get(
  '/api/staff/tables',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const tables = await listTables(staff.restaurant_id);
      res.status(200).json({ tables });
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.post(
  '/api/admin/tables',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createTableSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de mesa inválidos');
      }

      const staff = req.staffContext!;
      const data = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const table = await createTableClient(client, parsed.data);
        const qr = await createQrToken(client, { table_id: table.id });
        return { table, qr };
      });

      res.status(201).json(data);
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.patch(
  '/api/admin/tables/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateTableSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de actualización de mesa inválidos');
      }

      const staff = req.staffContext!;
      const tableId = parseUuid(req.params.id, 'table_id');
      const table = await updateTable(staff.restaurant_id, tableId, parsed.data);
      res.status(200).json({ table });
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.delete(
  '/api/admin/tables/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const tableId = parseUuid(req.params.id, 'table_id');
      const result = await deleteTable(staff.restaurant_id, tableId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.get(
  '/api/admin/tables/:id/qr',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const tableId = parseUuid(req.params.id, 'table_id');
      const qr = await runWithRestaurant(staff.restaurant_id, (client) =>
        getActiveQrTokenByTable(client, tableId)
      );
      res.status(200).json({ qr });
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.post(
  '/api/admin/tables/:id/qr/regenerate',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const tableId = parseUuid(req.params.id, 'table_id');
      const qr = await runWithRestaurant(staff.restaurant_id, (client) =>
        regenerateQrToken(client, tableId)
      );
      res.status(201).json({ qr });
    } catch (error) {
      next(error);
    }
  }
);

tablesRouter.post(
  '/api/admin/qr/:id/revoke',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const qrId = parseUuid(req.params.id, 'qr_id');
      const qr = await runWithRestaurant(staff.restaurant_id, (client) =>
        revokeQrToken(client, qrId, { revoked_by: staff.user_id })
      );
      res.status(200).json({ qr });
    } catch (error) {
      next(error);
    }
  }
);

export default tablesRouter;
