import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { requireClientAuth, requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { UnauthorizedError, ValidationError } from '../../shared/errors';
import { parseUuid } from '../../shared/validation/uuid';
import { emitTenantEvent } from '../../shared/realtime/sse';
import { isParticipantActive } from '../tables/participants/repository';
import {
  assignItemSplit,
  closeBillAndSession,
  getBillById,
  getOrCreateBillForSession,
  listSplitsBySession,
  recordPayment,
  recordRefund,
} from './repository';

const paymentSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['cash', 'card', 'transfer', 'voucher', 'other']),
  idempotency_key: z.string().trim().min(8).max(255),
  tip_amount: z.number().nonnegative().optional(),
  tip_percentage: z.number().min(0).max(1).nullable().optional(),
  received_by: z.string().uuid().nullable().optional(),
  reference: z.string().max(255).nullable().optional(),
});

const splitSchema = z.object({
  order_item_id: z.string().uuid(),
  participant_id: z.string().uuid(),
  quantity_assigned: z.number().positive(),
});

const refundSchema = z.object({
  amount: z.number().positive(),
  reason: z.string().trim().min(3).max(500),
});

export const billsRouter = Router();

// ============================================================
// Cliente (móvil / QR)
// ============================================================

billsRouter.post(
  '/api/client/bill/request',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.clientContext!;
      const bill = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }
        return getOrCreateBillForSession(client, ctx.session_id, null);
      });

      emitTenantEvent(
        ctx.restaurant_id,
        'bill.requested',
        { bill_id: bill.id, session_id: bill.session_id, total_amount: bill.total_amount },
        ctx.session_id
      );

      res.status(200).json({ bill });
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.get(
  '/api/client/bill',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.clientContext!;
      const data = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }
        const bill = await getOrCreateBillForSession(client, ctx.session_id, null);
        const splits = await listSplitsBySession(client, ctx.session_id);
        const metaRes = await client.query(
          `SELECT r.name AS restaurant_name, t.name AS table_name, r.logo_url, rs.receipt_footer
           FROM restaurants r
           JOIN tables t ON t.id = $2
           LEFT JOIN restaurant_settings rs ON rs.restaurant_id = r.id
           WHERE r.id = $1
           LIMIT 1`,
          [ctx.restaurant_id, ctx.table_id]
        );
        return {
          bill,
          splits,
          restaurant_name: metaRes.rows[0]?.restaurant_name || 'Koma',
          table_name: metaRes.rows[0]?.table_name || 'Mesa',
          logo_url: metaRes.rows[0]?.logo_url || null,
          receipt_footer: metaRes.rows[0]?.receipt_footer || null,
        };
      });

      res.status(200).json(data);
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.post(
  '/api/client/bill/splits',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = splitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de división de cuenta inválidos');
      }

      const ctx = req.clientContext!;
      const split = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }
        return assignItemSplit(client, { ...parsed.data, actor_user_id: null });
      });

      res.status(201).json({ split });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Personal / caja / administración
// ============================================================

billsRouter.post(
  '/api/staff/sessions/:sessionId/bill',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const sessionId = parseUuid(req.params.sessionId, 'session_id');
      const bill = await runWithRestaurant(staff.restaurant_id, (client) =>
        getOrCreateBillForSession(client, sessionId, staff.user_id)
      );
      res.status(200).json({ bill });
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.get(
  '/api/staff/bills/:billId',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const billId = parseUuid(req.params.billId, 'bill_id');
      const bill = await runWithRestaurant(staff.restaurant_id, (client) =>
        getBillById(client, billId)
      );
      res.status(200).json({ bill });
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.post(
  '/api/staff/bills/:billId/payments',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = paymentSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de pago inválidos');
      }

      const staff = req.staffContext!;
      const billId = parseUuid(req.params.billId, 'bill_id');
      const result = await runWithRestaurant(staff.restaurant_id, (client) =>
        recordPayment(client, billId, {
          ...parsed.data,
          processed_by: staff.user_id,
        })
      );

      if (!result.idempotent_replay) {
        emitTenantEvent(
          staff.restaurant_id,
          'bill.status_changed',
          {
            bill_id: result.bill.id,
            status: result.bill.status,
            amount_paid: result.bill.amount_paid,
            amount_pending: result.bill.amount_pending,
          },
          result.bill.session_id
        );
      }

      res.status(result.idempotent_replay ? 200 : 201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.post(
  '/api/staff/bills/:billId/close',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const billId = parseUuid(req.params.billId, 'bill_id');
      const bill = await runWithRestaurant(staff.restaurant_id, (client) =>
        closeBillAndSession(client, billId, staff.user_id)
      );

      emitTenantEvent(
        staff.restaurant_id,
        'bill.status_changed',
        { bill_id: bill.id, status: bill.status, closed_at: bill.closed_at },
        bill.session_id
      );
      emitTenantEvent(
        staff.restaurant_id,
        'table.session_changed',
        { session_id: bill.session_id, status: 'closed' },
        bill.session_id
      );

      res.status(200).json({ bill });
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.post(
  '/api/staff/bills/splits',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = splitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de división de cuenta inválidos');
      }

      const staff = req.staffContext!;
      const split = await runWithRestaurant(staff.restaurant_id, (client) =>
        assignItemSplit(client, { ...parsed.data, actor_user_id: staff.user_id })
      );
      res.status(201).json({ split });
    } catch (error) {
      next(error);
    }
  }
);

billsRouter.post(
  '/api/staff/payments/:paymentId/refunds',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = refundSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de reembolso inválidos');
      }

      const staff = req.staffContext!;
      const paymentId = parseUuid(req.params.paymentId, 'payment_id');
      const refund = await runWithRestaurant(staff.restaurant_id, (client) =>
        recordRefund(client, paymentId, {
          ...parsed.data,
          created_by: staff.user_id,
        })
      );
      res.status(201).json({ refund });
    } catch (error) {
      next(error);
    }
  }
);

export default billsRouter;
