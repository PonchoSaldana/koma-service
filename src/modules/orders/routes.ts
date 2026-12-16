import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { requireClientAuth, requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { UnauthorizedError, ValidationError } from '../../shared/errors';
import { parseUuid } from '../../shared/validation/uuid';
import { emitTenantEvent, registerSseClient } from '../../shared/realtime/sse';
import { isParticipantActive } from '../tables/participants/repository';
import { openSession } from '../tables/sessions/repository';
import { refreshBillForSessionIfExists } from '../bills/repository';
import {
  approveOrder,
  cancelOrder,
  createOrder,
  listKitchenQueue,
  listOrdersBySession,
  listOrdersForStaff,
  OrderStatus,
  transitionOrderStatus,
  updatePendingClientOrder,
} from './repository';

const createOrderSchema = z.object({
  service_type: z.enum(['dine_in', 'takeaway']).default('dine_in'),
  items: z
    .array(
      z.object({
        product_id: z.string().uuid(),
        quantity: z.number().int().positive(),
        notes: z.string().max(500).optional(),
      })
    )
    .min(1),
  notes: z.string().max(1000).optional(),
});

const statusTransitionSchema = z.object({
  status: z.enum(['in_preparing', 'ready', 'delivered']),
});

const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const ordersRouter = Router();

// ============================================================
// SSE en tiempo real (D8)
// ============================================================

ordersRouter.get(
  '/api/staff/events',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter', 'kitchen']),
  (req: Request, res: Response) => {
    const staff = req.staffContext!;
    registerSseClient(res, staff.restaurant_id);
  }
);

ordersRouter.get(
  '/api/client/events',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.clientContext!;
      const active = await runWithRestaurant(ctx.restaurant_id, (client) =>
        isParticipantActive(client, ctx.session_id, ctx.device_fingerprint)
      );
      if (!active) {
        throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
      }
      registerSseClient(res, ctx.restaurant_id, ctx.session_id);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Pedidos del cliente (móvil / QR)
// ============================================================

ordersRouter.post(
  '/api/client/orders',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos del pedido inválidos');
      }

      const ctx = req.clientContext!;
      const result = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }

        const order = await createOrder(client, {
          session_id: ctx.session_id,
          service_type: parsed.data.service_type,
          items: parsed.data.items,
          notes: parsed.data.notes,
        });
        const bill = await refreshBillForSessionIfExists(client, ctx.session_id);
        return { order, bill };
      });
      const { order, bill } = result;

      emitTenantEvent(
        ctx.restaurant_id,
        'order.created',
        { order_id: order.id, folio: order.folio, status: order.status, session_id: order.session_id },
        order.session_id
      );
      if (bill) emitTenantEvent(ctx.restaurant_id, 'bill.status_changed', {
        bill_id: bill.id, status: bill.status, total_amount: bill.total_amount,
        amount_paid: bill.amount_paid, amount_pending: bill.amount_pending,
      }, ctx.session_id);

      res.status(201).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.post(
  '/api/staff/tables/:tableId/orders',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Datos del pedido inválidos');
      const staff = req.staffContext!;
      const tableId = parseUuid(req.params.tableId, 'table_id');
      const result = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const session = await openSession(client, { table_id: tableId });
        const order = await createOrder(client, {
          session_id: session.id,
          service_type: parsed.data.service_type,
          items: parsed.data.items,
          notes: parsed.data.notes,
          waiter_id: staff.user_id,
          actor_user_id: staff.user_id,
        });
        const bill = await refreshBillForSessionIfExists(client, session.id);
        return { order, bill };
      });
      const { order, bill } = result;
      emitTenantEvent(staff.restaurant_id, 'order.created', {
        order_id: order.id, folio: order.folio, status: order.status,
        session_id: order.session_id, created_by_waiter: true,
      }, order.session_id);
      if (bill) emitTenantEvent(staff.restaurant_id, 'bill.status_changed', {
        bill_id: bill.id, status: bill.status, total_amount: bill.total_amount,
        amount_paid: bill.amount_paid, amount_pending: bill.amount_pending,
      }, order.session_id);
      res.status(201).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.patch(
  '/api/client/orders/:id',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Datos del pedido inválidos');
      const ctx = req.clientContext!;
      const active = await runWithRestaurant(ctx.restaurant_id, (client) =>
        isParticipantActive(client, ctx.session_id, ctx.device_fingerprint)
      );
      if (!active) throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
      const orderId = parseUuid(req.params.id, 'order_id');
      const order = await runWithRestaurant(ctx.restaurant_id, (client) =>
        updatePendingClientOrder(client, orderId, ctx.session_id, parsed.data)
      );
      emitTenantEvent(ctx.restaurant_id, 'order.updated', {
        order_id: order.id, folio: order.folio, status: order.status, session_id: order.session_id,
      }, order.session_id);
      res.status(200).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.get(
  '/api/client/orders',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.clientContext!;
      const orders = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }
        return listOrdersBySession(client, ctx.session_id);
      });

      res.status(200).json({ orders });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Operación: mesero, cocina y administrador
// ============================================================

ordersRouter.get(
  '/api/staff/orders',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
      const statuses = statusParam
        ? (statusParam.split(',').map((s) => s.trim()) as OrderStatus[])
        : undefined;

      const orders = await runWithRestaurant(staff.restaurant_id, (client) =>
        listOrdersForStaff(client, { statuses })
      );
      res.status(200).json({ orders });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.get(
  '/api/kitchen/queue',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const orders = await runWithRestaurant(staff.restaurant_id, (client) =>
        listKitchenQueue(client)
      );
      res.status(200).json({ orders });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.post(
  '/api/kitchen/orders/:id/accept',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const orderId = parseUuid(req.params.id, 'order_id');
      const order = await runWithRestaurant(staff.restaurant_id, (client) =>
        approveOrder(client, orderId, staff.user_id)
      );
      emitTenantEvent(staff.restaurant_id, 'order.status_changed', {
        order_id: order.id, folio: order.folio, status: order.status, session_id: order.session_id,
      }, order.session_id);
      res.status(200).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.post(
  '/api/staff/orders/:id/approve',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const orderId = parseUuid(req.params.id, 'order_id');
      const order = await runWithRestaurant(staff.restaurant_id, (client) =>
        approveOrder(client, orderId, staff.user_id)
      );

      emitTenantEvent(
        staff.restaurant_id,
        'order.status_changed',
        { order_id: order.id, folio: order.folio, status: order.status, session_id: order.session_id },
        order.session_id
      );

      res.status(200).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.patch(
  '/api/staff/orders/:id/status',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'kitchen', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = statusTransitionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Estado de pedido inválido');
      }

      const staff = req.staffContext!;
      const orderId = parseUuid(req.params.id, 'order_id');
      const order = await runWithRestaurant(staff.restaurant_id, (client) =>
        transitionOrderStatus(client, orderId, parsed.data.status, staff.user_id)
      );

      emitTenantEvent(
        staff.restaurant_id,
        'order.status_changed',
        { order_id: order.id, folio: order.folio, status: order.status, session_id: order.session_id },
        order.session_id
      );

      res.status(200).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

ordersRouter.post(
  '/api/staff/orders/:id/cancel',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = cancelOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Motivo de cancelación requerido (mínimo 3 caracteres)');
      }

      const staff = req.staffContext!;
      const orderId = parseUuid(req.params.id, 'order_id');
      const order = await runWithRestaurant(staff.restaurant_id, (client) =>
        cancelOrder(client, orderId, {
          cancelled_by: staff.user_id,
          actor_role: staff.role,
          reason: parsed.data.reason,
        })
      );

      emitTenantEvent(
        staff.restaurant_id,
        'order.status_changed',
        {
          order_id: order.id,
          folio: order.folio,
          status: order.status,
          reason: order.cancellation_reason,
          session_id: order.session_id,
        },
        order.session_id
      );

      res.status(200).json({ order });
    } catch (error) {
      next(error);
    }
  }
);

export default ordersRouter;
