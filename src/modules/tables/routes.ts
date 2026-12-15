import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { generateDeviceToken, verifyDeviceToken } from '../../shared/auth/jwt';
import { UnauthorizedError, ValidationError } from '../../shared/errors';
import { resolveQrTokenPublic, validateQrToken } from './qr_tokens/repository';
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

export default tablesRouter;
