import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../../shared/db/connection';
import { generateStaffToken, StaffRole } from '../../shared/auth/staff-jwt';
import { createRateLimiter } from '../../shared/middleware/rate-limit';
import { requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../shared/errors';

const loginSchema = z
  .object({
    identifier: z.string().trim().min(2).max(255).optional(),
    email: z.string().trim().min(2).max(255).optional(),
    password: z.string().min(1),
  })
  .refine((d) => Boolean(d.identifier || d.email), {
    message: 'Ingresa tu usuario o correo',
  });

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: () => parseInt(process.env.RATE_LIMIT_LOGIN_MAX || '20', 10),
  keyPrefix: 'auth_login',
});

export const authRouter = Router();

/**
 * POST /api/auth/login
 * Autentica a un usuario de restaurante con email + password (bcrypt).
 * El restaurant_id y rol se resuelven exclusivamente desde la BD mediante
 * app.get_user_memberships(), nunca desde el navegador (AGENTS.md regla 5).
 * Emite cookie HttpOnly + SameSite=Strict además del token de respuesta.
 */
authRouter.post(
  '/api/auth/login',
  loginRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Credenciales inválidas');
      }

      const identifier = (parsed.data.identifier || parsed.data.email || '').toLowerCase();
      const password = parsed.data.password;

      const userRes = await query(
        `SELECT id, email, username, password_hash, full_name, deleted_at, email_verified_at
         FROM users
         WHERE LOWER(email) = $1 OR LOWER(username) = $1
         LIMIT 1`,
        [identifier]
      );

      if (userRes.rows.length === 0 || userRes.rows[0].deleted_at) {
        throw new UnauthorizedError('Email o contraseña incorrectos');
      }

      const user = userRes.rows[0];
      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        throw new UnauthorizedError('Email o contraseña incorrectos');
      }

      // Verificar primero si es operador global de plataforma (platform_admin)
      const adminRes = await query(`SELECT app.is_platform_admin($1) AS is_admin`, [user.id]);
      if (adminRes.rows[0]?.is_admin) {
        const platformScopeId = '00000000-0000-0000-0000-000000000000';
        const staffToken = generateStaffToken({
          user_id: user.id,
          restaurant_id: platformScopeId,
          role: 'platform_admin',
          email: user.email,
        });

        res.cookie('staff_token', staffToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'strict',
          maxAge: 12 * 60 * 60 * 1000,
          path: '/',
        });

        res.status(200).json({
          access_token: staffToken,
          user: {
            id: user.id,
            email: user.email,
            full_name: user.full_name,
          },
          restaurant: {
            id: platformScopeId,
            name: 'Koma Plataforma',
            status: 'active',
            role: 'platform_admin',
          },
          memberships: [],
        });
        return;
      }

      const membershipsRes = await query(
        `SELECT restaurant_id, restaurant_name, restaurant_status, role_name
         FROM app.get_user_memberships($1)`,
        [user.id]
      );

      if (membershipsRes.rows.length === 0) {
        throw new ForbiddenError('El usuario no tiene una membresía activa en ningún restaurante');
      }

      const primary = membershipsRes.rows[0];

      if (primary.role_name === 'restaurant_owner' && !user.email_verified_at) {
        throw new ForbiddenError('Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja o reenvía el enlace desde el registro.');
      }

      if (primary.restaurant_status === 'pending') {
        throw new ForbiddenError('Tu cuenta está pendiente de aprobación por el administrador de Koma.');
      }
      if (primary.restaurant_status === 'suspended' || primary.restaurant_status === 'cancelled') {
        throw new ForbiddenError('Tu cuenta ha sido pausada por falta de pago o suspensión administrativa.');
      }

      const staffToken = generateStaffToken({
        user_id: user.id,
        restaurant_id: primary.restaurant_id,
        role: primary.role_name as StaffRole,
        email: user.email,
      });

      res.cookie('staff_token', staffToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 12 * 60 * 60 * 1000,
        path: '/',
      });

      res.status(200).json({
        access_token: staffToken,
        user: {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
        },
        restaurant: {
          id: primary.restaurant_id,
          name: primary.restaurant_name,
          status: primary.restaurant_status,
          role: primary.role_name,
        },
        memberships: membershipsRes.rows,
      });
    } catch (error) {
      next(error);
    }
  }
);

authRouter.post('/api/auth/logout', (_req: Request, res: Response) => {
  res.clearCookie('staff_token', { path: '/' });
  res.status(200).json({ ok: true });
});

authRouter.get(
  '/api/auth/me',
  requireStaffAuth(),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const userRes = await query(
        `SELECT id, email, full_name FROM users WHERE id = $1 LIMIT 1`,
        [staff.user_id]
      );

      if (staff.role === 'platform_admin') {
        res.status(200).json({
          user: userRes.rows[0] || { id: staff.user_id, email: staff.email, full_name: staff.email },
          restaurant: {
            id: staff.restaurant_id,
            name: 'Koma Plataforma',
            status: 'active',
            role: 'platform_admin',
          },
        });
        return;
      }

      const membershipsRes = await query(
        `SELECT restaurant_id, restaurant_name, restaurant_status, role_name
         FROM app.get_user_memberships($1)`,
        [staff.user_id]
      );
      const current = membershipsRes.rows.find((m) => m.restaurant_id === staff.restaurant_id) || membershipsRes.rows[0];
      res.status(200).json({
        user: userRes.rows[0] || { id: staff.user_id, email: staff.email, full_name: staff.email },
        restaurant: current
          ? {
              id: current.restaurant_id,
              name: current.restaurant_name,
              status: current.restaurant_status,
              role: current.role_name,
            }
          : { id: staff.restaurant_id, name: 'Koma', status: 'active', role: staff.role },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default authRouter;
