import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { runWithRestaurant } from '../../shared/middleware/tenant-middleware';
import { requireClientAuth, requireStaffAuth } from '../../shared/middleware/auth-middleware';
import { UnauthorizedError, ValidationError } from '../../shared/errors';
import { parseUuid } from '../../shared/validation/uuid';
import { isParticipantActive } from '../tables/participants/repository';
import { emitTenantEvent } from '../../shared/realtime/sse';
import {
  createCategory,
  createProduct,
  archiveProduct,
  listCategories,
  listProducts,
  recordProductCost,
  setProductAvailability,
  updateCategory,
  updateProduct,
} from './repository';

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sort_order: z.number().int().min(0).optional(),
  is_active: z.boolean().optional(),
});

const categoryUpdateSchema = categoryCreateSchema.partial();

const safeImageUrlSchema = z
  .string()
  .trim()
  .refine(
    (u) => u.startsWith('https://') || u.startsWith('http://') || u.startsWith('/'),
    'La URL de imagen debe iniciar con https://, http:// o /'
  );

const productCreateSchema = z.object({
  category_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(180),
  description: z.string().max(1000).nullable().optional(),
  price: z.number().nonnegative(),
  tax_rate: z.number().min(0).max(1).optional(),
  is_available: z.boolean().optional(),
  image_url: safeImageUrlSchema.nullable().optional(),
  sort_order: z.number().int().min(0).optional(),
});

const productCostSchema = z.object({
  cost_amount: z.number().nonnegative(),
  source: z.string().trim().min(2).max(50).optional(),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
});

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const productUpdateSchema = productCreateSchema.partial();

const availabilitySchema = z.object({
  is_available: z.boolean(),
});

export const catalogRouter = Router();

/**
 * GET /api/client/menu
 * Menú público acotado a la sesión activa del cliente (HU-2.3).
 * Solo devuelve categorías activas y productos disponibles del restaurante.
 */
catalogRouter.get(
  '/api/client/menu',
  requireClientAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.clientContext!;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const categoryId = typeof req.query.category_id === 'string' && req.query.category_id.length > 0
        ? parseUuid(req.query.category_id, 'category_id')
        : undefined;

      const data = await runWithRestaurant(ctx.restaurant_id, async (client) => {
        const active = await isParticipantActive(client, ctx.session_id, ctx.device_fingerprint);
        if (!active) {
          throw new UnauthorizedError('La sesión ha sido cerrada o el acceso fue revocado');
        }

        const [categories, products] = await Promise.all([
          listCategories(client, true),
          listProducts(client, { onlyAvailable: true, search, categoryId }),
        ]);

        return { categories, products };
      });

      res.status(200).json(data);
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Administración de categorías (owner / admin)
// ============================================================

catalogRouter.get(
  '/api/admin/categories',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const categories = await runWithRestaurant(staff.restaurant_id, (client) =>
        listCategories(client, false)
      );
      res.status(200).json({ categories });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.post(
  '/api/admin/categories',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = categoryCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de categoría inválidos');
      }

      const staff = req.staffContext!;
      const category = await runWithRestaurant(staff.restaurant_id, (client) =>
        createCategory(client, parsed.data)
      );
      res.status(201).json({ category });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.patch(
  '/api/admin/categories/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = categoryUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de actualización de categoría inválidos');
      }

      const staff = req.staffContext!;
      const categoryId = parseUuid(req.params.id, 'category_id');
      const category = await runWithRestaurant(staff.restaurant_id, (client) =>
        updateCategory(client, categoryId, parsed.data)
      );
      res.status(200).json({ category });
    } catch (error) {
      next(error);
    }
  }
);

// ============================================================
// Administración de productos (owner / admin + disponibilidad cocina/mesero)
// ============================================================

catalogRouter.get(
  '/api/admin/products',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const categoryId = typeof req.query.category_id === 'string' && req.query.category_id.length > 0
        ? parseUuid(req.query.category_id, 'category_id')
        : undefined;

      const products = await runWithRestaurant(staff.restaurant_id, (client) =>
        listProducts(client, { onlyAvailable: false, search, categoryId })
      );
      res.status(200).json({ products });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.post(
  '/api/admin/uploads/product-image',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  upload.single('image'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = req.file;
      if (!file) {
        throw new ValidationError('Debes seleccionar una imagen');
      }
      const ext = ALLOWED_IMAGE_MIMES[file.mimetype];
      if (!ext) {
        throw new ValidationError('Formato no permitido. Usa JPG, PNG o WebP');
      }

      const staff = req.staffContext!;
      const dir = path.resolve(process.cwd(), 'uploads', 'products', staff.restaurant_id);
      fs.mkdirSync(dir, { recursive: true });

      const filename = `${randomUUID()}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), file.buffer);

      res.status(201).json({
        image_url: `/uploads/products/${staff.restaurant_id}/${filename}`,
      });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.post(
  '/api/admin/products',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = productCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de producto inválidos');
      }

      const staff = req.staffContext!;
      const product = await runWithRestaurant(staff.restaurant_id, (client) =>
        createProduct(client, parsed.data)
      );
      res.status(201).json({ product });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.patch(
  '/api/admin/products/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = productUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de actualización de producto inválidos');
      }

      const staff = req.staffContext!;
      const productId = parseUuid(req.params.id, 'product_id');
      const product = await runWithRestaurant(staff.restaurant_id, (client) =>
        updateProduct(client, productId, parsed.data)
      );
      res.status(200).json({ product });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.delete(
  '/api/admin/products/:id',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = req.staffContext!;
      const productId = parseUuid(req.params.id, 'product_id');
      await runWithRestaurant(staff.restaurant_id, (client) => archiveProduct(client, productId));
      emitTenantEvent(staff.restaurant_id, 'product.availability_changed', {
        product_id: productId,
        is_available: false,
      });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.patch(
  '/api/admin/products/:id/availability',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin', 'waiter', 'kitchen']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = availabilitySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Valor de disponibilidad inválido');
      }

      const staff = req.staffContext!;
      const productId = parseUuid(req.params.id, 'product_id');
      const product = await runWithRestaurant(staff.restaurant_id, (client) =>
        setProductAvailability(client, productId, parsed.data.is_available)
      );

      emitTenantEvent(staff.restaurant_id, 'product.availability_changed', {
        product_id: product.id,
        is_available: product.is_available,
      });

      res.status(200).json({ product });
    } catch (error) {
      next(error);
    }
  }
);

catalogRouter.post(
  '/api/admin/products/:id/cost',
  requireStaffAuth(['restaurant_owner', 'restaurant_admin']),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = productCostSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Datos de costo inválidos');
      }

      const staff = req.staffContext!;
      const productId = parseUuid(req.params.id, 'product_id');
      const costEntry = await runWithRestaurant(staff.restaurant_id, (client) =>
        recordProductCost(client, productId, {
          ...parsed.data,
          created_by: staff.user_id,
        })
      );
      res.status(201).json({ cost: costEntry });
    } catch (error) {
      next(error);
    }
  }
);

export default catalogRouter;
