import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ValidationError } from '../../shared/errors';
import { createRateLimiter } from '../../shared/middleware/rate-limit';
import { onboardRestaurant, verifyRestaurantEmail } from './repository';

const strongPasswordSchema = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(128)
  .regex(/[A-Z]/, 'Debe incluir una mayúscula')
  .regex(/[a-z]/, 'Debe incluir una minúscula')
  .regex(/[0-9]/, 'Debe incluir un número')
  .regex(/[^A-Za-z0-9]/, 'Debe incluir un carácter especial');

const registerSchema = z.object({
  restaurant_name: z.string().trim().min(2).max(255),
  restaurant_email: z.string().trim().email().optional().or(z.literal('')),
  address: z.string().max(500).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().min(3).max(64).optional(),
  owner_email: z.string().trim().email(),
  owner_password: strongPasswordSchema,
  owner_full_name: z.string().trim().min(2).max(255),
  plan_code: z.string().max(100).optional(),
});

const verifyEmailSchema = z.object({
  token: z.string().trim().min(16),
});

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: parseInt(process.env.RATE_LIMIT_REGISTER_MAX || '10', 10),
  keyPrefix: 'public_register',
});

export const onboardingRouter = Router();

/**
 * POST /api/public/restaurants/register
 * Self-registration de restaurante (HU-1.1, D2).
 * Crea restaurante en estado `pending` + suscripción `trial` + `restaurant_owner`,
 * requiriendo verificación de email antes de activar operación.
 */
onboardingRouter.post(
  '/api/public/restaurants/register',
  registerLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de registro inválidos');
      }

      const result = await onboardRestaurant(parsed.data, 'pending');
      res.status(201).json({
        restaurant_id: result.restaurant_id,
        user_id: result.user_id,
        subscription_id: result.subscription_id,
        status: result.status,
        verification_required: true,
        ...(process.env.NODE_ENV !== 'production' ? { verification_token: result.verification_token } : {}),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/public/auth/verify-email
 * Verifica el email del propietario y activa el restaurante (pending -> active, D2).
 */
onboardingRouter.post(
  '/api/public/auth/verify-email',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = verifyEmailSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Token de verificación inválido');
      }

      const result = await verifyRestaurantEmail(parsed.data.token);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

export default onboardingRouter;
