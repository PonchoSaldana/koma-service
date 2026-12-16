import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { runWithRestaurant } from '../../../shared/middleware/tenant-middleware';
import { requireStaffAuth } from '../../../shared/middleware/auth-middleware';
import { assertTenantContext } from '../../../shared/db/connection';
import { NotFoundError, ValidationError } from '../../../shared/errors';

const safeUrlSchema = z
  .string()
  .trim()
  .refine(
    (u) => u.startsWith('https://') || u.startsWith('http://') || u.startsWith('/'),
    'URL debe iniciar con https://, http:// o /'
  );

const updateRestaurantSchema = z.object({
  name: z.string().trim().min(2).max(255).optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  currency: z.string().trim().length(3).optional(),
  timezone: z.string().trim().min(3).max(64).optional(),
  logo_url: safeUrlSchema.nullable().optional(),
});

const updateSettingsSchema = z.object({
  tax_included_in_prices: z.boolean().optional(),
  default_tax_rate: z.number().min(0).max(1).optional(),
  receipt_footer: z.string().max(1000).nullable().optional(),
  require_waiter_approval: z.boolean().optional(),
});

export const settingsRouter = Router();

settingsRouter.get(
  '/api/admin/restaurant',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const restaurant = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const ctx = await assertTenantContext(client);
        const r = await client.query(
          `SELECT id, name, email, phone, address, currency, timezone, status, slug, logo_url, created_at, updated_at
           FROM restaurants WHERE id = $1`,
          [ctx]
        );
        if (r.rows.length === 0) throw new NotFoundError('Restaurante no encontrado');
        return r.rows[0];
      });
      res.status(200).json({ restaurant });
    } catch (error) {
      next(error);
    }
  }
);

settingsRouter.patch(
  '/api/admin/restaurant',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateRestaurantSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de perfil de restaurante inválidos');
      }

      const staff = req.staffContext!;
      const restaurant = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const ctx = await assertTenantContext(client);
        const updates = parsed.data;
        const setClauses: string[] = [];
        const values: unknown[] = [];
        let idx = 1;

        if (updates.name !== undefined) {
          setClauses.push(`name = $${idx++}`);
          values.push(updates.name);
        }
        if (updates.phone !== undefined) {
          setClauses.push(`phone = $${idx++}`);
          values.push(updates.phone);
        }
        if (updates.address !== undefined) {
          setClauses.push(`address = $${idx++}`);
          values.push(updates.address);
        }
        if (updates.currency !== undefined) {
          setClauses.push(`currency = $${idx++}`);
          values.push(updates.currency.toUpperCase());
        }
        if (updates.timezone !== undefined) {
          setClauses.push(`timezone = $${idx++}`);
          values.push(updates.timezone);
        }
        if (updates.logo_url !== undefined) {
          setClauses.push(`logo_url = $${idx++}`);
          values.push(updates.logo_url);
        }

        if (setClauses.length === 0) {
          throw new ValidationError('No hay campos para actualizar');
        }

        setClauses.push('updated_at = NOW()');
        values.push(ctx);

        const r = await client.query(
          `UPDATE restaurants SET ${setClauses.join(', ')} WHERE id = $${idx}
           RETURNING id, name, email, phone, address, currency, timezone, status, slug, logo_url, created_at, updated_at`,
          values
        );
        return r.rows[0];
      });

      res.status(200).json({ restaurant });
    } catch (error) {
      next(error);
    }
  }
);

settingsRouter.get(
  '/api/admin/settings',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const settings = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const ctx = await assertTenantContext(client);
        const r = await client.query(
          `SELECT id, restaurant_id, tax_included_in_prices, default_tax_rate, receipt_footer, require_waiter_approval, created_at, updated_at
           FROM restaurant_settings WHERE restaurant_id = $1`,
          [ctx]
        );
        if (r.rows.length === 0) throw new NotFoundError('Configuración no encontrada');
        return r.rows[0];
      });
      res.status(200).json({ settings });
    } catch (error) {
      next(error);
    }
  }
);

settingsRouter.patch(
  '/api/admin/settings',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de configuración inválidos');
      }

      const staff = req.staffContext!;
      const settings = await runWithRestaurant(staff.restaurant_id, async (client) => {
        const ctx = await assertTenantContext(client);
        const updates = parsed.data;
        const setClauses: string[] = [];
        const values: unknown[] = [];
        let idx = 1;

        if (updates.tax_included_in_prices !== undefined) {
          setClauses.push(`tax_included_in_prices = $${idx++}`);
          values.push(updates.tax_included_in_prices);
        }
        if (updates.default_tax_rate !== undefined) {
          setClauses.push(`default_tax_rate = $${idx++}`);
          values.push(updates.default_tax_rate);
        }
        if (updates.receipt_footer !== undefined) {
          setClauses.push(`receipt_footer = $${idx++}`);
          values.push(updates.receipt_footer);
        }
        if (updates.require_waiter_approval !== undefined) {
          setClauses.push(`require_waiter_approval = $${idx++}`);
          values.push(updates.require_waiter_approval);
        }

        if (setClauses.length === 0) {
          throw new ValidationError('No hay campos para actualizar');
        }

        setClauses.push('updated_at = NOW()');
        values.push(ctx);

        const r = await client.query(
          `UPDATE restaurant_settings SET ${setClauses.join(', ')} WHERE restaurant_id = $${idx}
           RETURNING id, restaurant_id, tax_included_in_prices, default_tax_rate, receipt_footer, require_waiter_approval, created_at, updated_at`,
          values
        );
        if (r.rows.length === 0) throw new NotFoundError('Configuración no encontrada');
        return r.rows[0];
      });

      res.status(200).json({ settings });
    } catch (error) {
      next(error);
    }
  }
);

export default settingsRouter;
