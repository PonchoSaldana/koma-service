import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { runWithRestaurant } from '../../../shared/middleware/tenant-middleware';
import { requireStaffAuth } from '../../../shared/middleware/auth-middleware';
import { ValidationError } from '../../../shared/errors';
import { parseUuid } from '../../../shared/validation/uuid';
import { inviteWorker, listWorkers, updateWorkerMembership } from './repository';

const strongPasswordSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(128)
  .regex(/[A-Z]/, 'Debe incluir una mayúscula')
  .regex(/[a-z]/, 'Debe incluir una minúscula')
  .regex(/[0-9]/, 'Debe incluir un número')
  .regex(/[^A-Za-z0-9]/, 'Debe incluir un carácter especial');

const inviteSchema = z
  .object({
    email: z.string().trim().email().optional().or(z.literal('')),
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_.-]{3,32}$/, 'Usuario de 3 a 32 caracteres (letras, números, ., _, -)')
      .optional()
      .or(z.literal('')),
    full_name: z.string().trim().min(2).max(255),
    password: strongPasswordSchema,
    role: z.enum(['restaurant_admin', 'waiter', 'kitchen']),
  })
  .refine((d) => Boolean(d.email?.trim() || d.username?.trim()), {
    message: 'Debes indicar usuario o correo electrónico',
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
        throw new ValidationError(parsed.error.issues[0]?.message || 'Datos de trabajador inválidos');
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
