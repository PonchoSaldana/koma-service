import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { runWithRestaurant } from '../../../shared/middleware/tenant-middleware';
import { requireStaffAuth } from '../../../shared/middleware/auth-middleware';
import { ValidationError } from '../../../shared/errors';
import { parseUuid } from '../../../shared/validation/uuid';
import { inviteWorker, listWorkers, updateWorkerMembership } from './repository';

const inviteSchema = z.object({
  email: z.string().trim().email(),
  full_name: z.string().trim().min(2).max(255),
  password: z.string().min(8).max(128),
  role: z.enum(['restaurant_admin', 'waiter', 'kitchen']),
});

const updateWorkerSchema = z.object({
  role: z.enum(['restaurant_admin', 'waiter', 'kitchen']).optional(),
  is_active: z.boolean().optional(),
});

export const workersRouter = Router();

workersRouter.get(
  '/api/admin/workers',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const workers = await runWithRestaurant(staff.restaurant_id, (client) => listWorkers(client));
      res.status(200).json({ workers });
    } catch (error) {
      next(error);
    }
  }
);

workersRouter.post(
  '/api/admin/workers',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = inviteSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de trabajador inválidos');
      }

      const staff = req.staffContext!;
      const worker = await runWithRestaurant(staff.restaurant_id, (client) =>
        inviteWorker(client, { ...parsed.data, invited_by: staff.user_id })
      );
      res.status(201).json({ worker });
    } catch (error) {
      next(error);
    }
  }
);

workersRouter.patch(
  '/api/admin/workers/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateWorkerSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de actualización inválidos');
      }

      const staff = req.staffContext!;
      const membershipId = parseUuid(req.params.id, 'membership_id');
      const worker = await runWithRestaurant(staff.restaurant_id, (client) =>
        updateWorkerMembership(client, membershipId, {
          ...parsed.data,
          updated_by: staff.user_id,
        })
      );
      res.status(200).json({ worker });
    } catch (error) {
      next(error);
    }
  }
);

export default workersRouter;
