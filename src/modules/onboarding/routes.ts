import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError, ValidationError } from '../../shared/errors';
import { createRateLimiter } from '../../shared/middleware/rate-limit';
import { isVerificationEmailConfigured, sendVerificationEmail } from '../../shared/email/mailer';
import { createResendVerificationToken, onboardRestaurant, verifyRestaurantEmail } from './repository';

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

const resendVerificationSchema = z.object({
  email: z.string().trim().email().max(255),
});

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: parseInt(process.env.RATE_LIMIT_REGISTER_MAX || '10', 10),
  keyPrefix: 'public_register',
});

const resendVerificationLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: () => parseInt(process.env.RATE_LIMIT_EMAIL_RESEND_MAX || '5', 10),
  keyPrefix: 'email_verification_resend',
});

const verifyEmailLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: () => parseInt(process.env.RATE_LIMIT_EMAIL_VERIFY_MAX || '20', 10),
  keyPrefix: 'email_verification',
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

      const emailConfigured = isVerificationEmailConfigured();
      if (process.env.NODE_ENV === 'production' && !emailConfigured) {
        throw new AppError('El correo de verificación no está configurado. Contacta al administrador de Koma.', 503);
      }

      const result = await onboardRestaurant(parsed.data, 'pending');
      let emailSent = false;
      if (emailConfigured && result.verification_token) {
        try {
          await sendVerificationEmail({
            email: parsed.data.owner_email,
            fullName: parsed.data.owner_full_name,
            token: result.verification_token,
          });
          emailSent = true;
        } catch (error) {
          console.error('No se pudo enviar el correo de verificación:', error instanceof Error ? error.message : 'Error SMTP');
        }
      }
      res.status(201).json({
        restaurant_id: result.restaurant_id,
        user_id: result.user_id,
        subscription_id: result.subscription_id,
        status: result.status,
        verification_required: true,
        email_sent: emailSent,
        ...(process.env.NODE_ENV !== 'production' ? { verification_token: result.verification_token } : {}),
      });
    } catch (error) {
      next(error);
    }
  }
);

onboardingRouter.post(
  '/api/public/auth/resend-verification',
  resendVerificationLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = resendVerificationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Correo electrónico inválido');
      }
      if (!isVerificationEmailConfigured()) {
        throw new AppError('El correo de verificación no está configurado. Contacta al administrador de Koma.', 503);
      }

      const pendingAccount = await createResendVerificationToken(parsed.data.email);
      if (pendingAccount) {
        try {
          await sendVerificationEmail({
            email: pendingAccount.email,
            fullName: pendingAccount.full_name,
            token: pendingAccount.token,
          });
        } catch (error) {
          console.error('No se pudo reenviar el correo de verificación:', error instanceof Error ? error.message : 'Error SMTP');
        }
      }

      // Respuesta idéntica para no revelar si un correo tiene una cuenta pendiente.
      res.status(200).json({
        ok: true,
        message: 'Si existe una cuenta pendiente para ese correo, enviaremos un nuevo enlace.',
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
  verifyEmailLimiter,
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
