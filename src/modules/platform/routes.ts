import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { ValidationError } from '../../shared/errors';
import { parseUuid } from '../../shared/validation/uuid';
import { createRateLimiter } from '../../shared/middleware/rate-limit';
import { onboardRestaurant } from '../onboarding/repository';
import {
  listPlatformContactMessages,
  submitContactMessage,
  updatePlatformContactMessage,
} from './contact-messages/repository';
import {
  createSubscriptionPlan,
  getPlatformAggregatedMetrics,
  listPlatformRestaurants,
  listSubscriptionPlans,
  setRestaurantStatusAsPlatform,
} from './subscriptions/repository';

const createPlanSchema = z.object({
  code: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(255),
  description: z.string().max(1000).optional(),
  price_monthly_cents: z.number().int().min(0),
  currency: z.string().length(3).optional(),
  trial_days: z.number().int().min(0).optional(),
  max_tables: z.number().int().positive().nullable().optional(),
  max_workers: z.number().int().positive().nullable().optional(),
  max_products: z.number().int().positive().nullable().optional(),
  features: z.record(z.unknown()).optional(),
});

const manualRestaurantSchema = z.object({
  restaurant_name: z.string().trim().min(2).max(255),
  restaurant_email: z.string().trim().email(),
  address: z.string().max(500).optional(),
  currency: z.string().length(3).optional(),
  timezone: z.string().min(3).max(64).optional(),
  owner_email: z.string().trim().email(),
  owner_password: z.string().min(8).max(128),
  owner_full_name: z.string().trim().min(2).max(255),
  plan_code: z.string().max(100).optional(),
});

const statusSchema = z.object({
  status: z.enum(['pending', 'active', 'suspended', 'cancelled']),
});

const contactMessageSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(32).optional().or(z.literal('')),
  restaurant_name: z.string().trim().max(180).optional().or(z.literal('')),
  message: z.string().trim().min(10).max(2000),
  consent_to_contact: z.literal(true),
  website: z.string().max(200).optional(),
});

const contactMessageStatusSchema = z.object({
  status: z.enum(['new', 'read', 'closed']),
});

const contactMessageLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  keyPrefix: 'public_contact_message',
});

export const platformRouter = Router();

platformRouter.post(
  '/api/public/contact',
  contactMessageLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = contactMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Revisa los datos del formulario de contacto');
      }

      // Campo trampa para filtrar bots sin revelar su detección al remitente.
      if (!parsed.data.website?.trim()) {
        await submitContactMessage(parsed.data);
      }
      res.status(201).json({ ok: true, message: 'Recibimos tu mensaje. Te contactaremos pronto.' });
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.get(
  '/api/platform/contact-messages',
  requireStaffAuth(['platform_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const messages = await listPlatformContactMessages(req.staffContext!.user_id);
      res.status(200).json({ messages });
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.patch(
  '/api/platform/contact-messages/:id',
  requireStaffAuth(['platform_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = contactMessageStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Estado de mensaje inválido');
      }
      const messageId = parseUuid(req.params.id, 'contact_message_id');
      const message = await updatePlatformContactMessage(
        messageId,
        parsed.data.status,
        req.staffContext!.user_id
      );
      if (!message) {
        res.status(404).json({ message: 'Mensaje de contacto no encontrado.' });
        return;
      }
      res.status(200).json({ message });
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.get(
  '/api/platform/plans',
  requireStaffAuth(['platform_admin']),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const plans = await listSubscriptionPlans();
      res.status(200).json({ plans });
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.post(
  '/api/platform/plans',
  requireStaffAuth(['platform_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de plan inválidos');
      }
      const plan = await createSubscriptionPlan(parsed.data);
      res.status(201).json({ plan });
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.get(
  '/api/platform/restaurants',
  requireStaffAuth(['platform_admin']),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const restaurants = await listPlatformRestaurants();
      res.status(200).json({ restaurants });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/platform/restaurants
 * Alta manual de restaurante desde el panel SaaS (HU-1.2, D2).
 */
platformRouter.post(
  '/api/platform/restaurants',
  requireStaffAuth(['platform_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = manualRestaurantSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de restaurante inválidos');
      }
      const result = await onboardRestaurant(parsed.data, 'active');
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }
);

platformRouter.patch(
  '/api/platform/restaurants/:id/status',
  requireStaffAuth(['platform_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Estado de restaurante inválido');
      }
      const staff = req.staffContext!;
      const restaurantId = parseUuid(req.params.id, 'restaurant_id');
      const result = await setRestaurantStatusAsPlatform(
        restaurantId,
        parsed.data.status,
        staff.user_id
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/platform/metrics
 * Métricas globales agregadas y auditadas (HU-6.2), sin exponer datos operativos de cada restaurante.
 */
platformRouter.get(
  '/api/platform/metrics',
  requireStaffAuth(['platform_admin']),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const metrics = await getPlatformAggregatedMetrics();
      res.status(200).json({ metrics });
    } catch (error) {
      next(error);
    }
  }
);

export default platformRouter;
