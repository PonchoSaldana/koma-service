import { PoolClient } from 'pg';
import { assertTenantContext } from '../../shared/db/connection';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors';

export interface MenuCategory {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Product {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  tax_rate: number;
  is_available: boolean;
  is_active: boolean;
  image_url: string | null;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

export interface CreateCategoryInput {
  name: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface UpdateCategoryInput {
  name?: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface CreateProductInput {
  category_id?: string | null;
  name: string;
  description?: string | null;
  price: number;
  tax_rate?: number;
  is_available?: boolean;
  image_url?: string | null;
  sort_order?: number;
}

export interface UpdateProductInput {
  category_id?: string | null;
  name?: string;
  description?: string | null;
  price?: number;
  tax_rate?: number;
  is_available?: boolean;
  image_url?: string | null;
  sort_order?: number;
}

export interface ListProductsFilter {
  onlyAvailable?: boolean;
  categoryId?: string;
  search?: string;
}

async function requireCtx(client: PoolClient): Promise<string> {
  const ctx = await assertTenantContext(client);
  if (!ctx) {
    throw new Error('Contexto de tenant no establecido');
  }
  return ctx;
}

// ============================================================
// Categorías
// ============================================================

export async function createCategory(
  client: PoolClient,
  input: CreateCategoryInput
): Promise<MenuCategory> {
  const ctx = await requireCtx(client);
  const result = await client.query(
    `INSERT INTO menu_categories (restaurant_id, name, sort_order, is_active)
     VALUES ($1, $2, $3, $4)
     RETURNING id, restaurant_id, name, sort_order, is_active, created_at, updated_at`,
    [ctx, input.name, input.sort_order ?? 0, input.is_active ?? true]
  );
  return result.rows[0];
}

export async function listCategories(
  client: PoolClient,
  onlyActive: boolean = false
): Promise<MenuCategory[]> {
  const ctx = await requireCtx(client);
  const result = await client.query(
    `SELECT id, restaurant_id, name, sort_order, is_active, created_at, updated_at
     FROM menu_categories
     WHERE restaurant_id = $1 ${onlyActive ? 'AND is_active = TRUE' : ''}
     ORDER BY sort_order ASC, name ASC`,
    [ctx]
  );
  return result.rows;
}

export async function updateCategory(
  client: PoolClient,
  id: string,
  updates: UpdateCategoryInput
): Promise<MenuCategory> {
  const ctx = await requireCtx(client);
  const setClauses: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (updates.name !== undefined) {
    setClauses.push(`name = $${idx++}`);
    values.push(updates.name);
  }
  if (updates.sort_order !== undefined) {
    setClauses.push(`sort_order = $${idx++}`);
    values.push(updates.sort_order);
  }
  if (updates.is_active !== undefined) {
    setClauses.push(`is_active = $${idx++}`);
    values.push(updates.is_active);
  }

  if (setClauses.length === 0) {
    const existing = await client.query(
      `SELECT id, restaurant_id, name, sort_order, is_active, created_at, updated_at
       FROM menu_categories WHERE id = $1 AND restaurant_id = $2`,
      [id, ctx]
    );
    if (existing.rows.length === 0) throw new NotFoundError('Categoría no encontrada');
    return existing.rows[0];
  }

  setClauses.push('updated_at = NOW()');
  values.push(id, ctx);

  const result = await client.query(
    `UPDATE menu_categories
     SET ${setClauses.join(', ')}
     WHERE id = $${idx} AND restaurant_id = $${idx + 1}
     RETURNING id, restaurant_id, name, sort_order, is_active, created_at, updated_at`,
    values
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Categoría no encontrada');
  }
  return result.rows[0];
}

// ============================================================
// Productos
// ============================================================

export async function createProduct(
  client: PoolClient,
  input: CreateProductInput
): Promise<Product> {
  const ctx = await requireCtx(client);

  // Verificar límite del plan (max_products, HU-7.1)
  const limitRes = await client.query(
    `SELECT p.max_products,
            (SELECT COUNT(*) FROM products pr WHERE pr.restaurant_id = $1 AND pr.is_active = TRUE)::int AS current_products
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = $1
     LIMIT 1`,
    [ctx]
  );
  if (limitRes.rows.length > 0 && limitRes.rows[0].max_products !== null) {
    const { max_products, current_products } = limitRes.rows[0];
    if (current_products >= max_products) {
      throw new ForbiddenError(`Límite de productos del plan alcanzado (${max_products})`);
    }
  }

  if (input.category_id) {
    const catCheck = await client.query(
      `SELECT id FROM menu_categories WHERE id = $1 AND restaurant_id = $2`,
      [input.category_id, ctx]
    );
    if (catCheck.rows.length === 0) {
      throw new NotFoundError('Categoría no encontrada');
    }
  }

  const result = await client.query(
    `INSERT INTO products (restaurant_id, category_id, name, description, price, tax_rate, is_available, image_url, sort_order)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, restaurant_id, category_id, name, description, price, tax_rate, is_available, is_active, image_url, sort_order, created_at, updated_at`,
    [
      ctx,
      input.category_id ?? null,
      input.name,
      input.description ?? null,
      input.price,
      input.tax_rate ?? 0.16,
      input.is_available ?? true,
      input.image_url ?? null,
      input.sort_order ?? 0,
    ]
  );

  return result.rows[0];
}

export async function getProductById(client: PoolClient, id: string): Promise<Product> {
  const ctx = await requireCtx(client);
  const result = await client.query(
    `SELECT id, restaurant_id, category_id, name, description, price, tax_rate, is_available, is_active, image_url, sort_order, created_at, updated_at
     FROM products
     WHERE id = $1 AND restaurant_id = $2 AND is_active = TRUE`,
    [id, ctx]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError('Producto no encontrado');
  }
  return result.rows[0];
}

export async function listProducts(
  client: PoolClient,
  filter: ListProductsFilter = {}
): Promise<Product[]> {
  const ctx = await requireCtx(client);
  const conditions: string[] = ['restaurant_id = $1', 'is_active = TRUE'];
  const values: unknown[] = [ctx];
  let idx = 2;

  if (filter.onlyAvailable) {
    conditions.push('is_available = TRUE');
  }
  if (filter.categoryId) {
    conditions.push(`category_id = $${idx++}`);
    values.push(filter.categoryId);
  }
  if (filter.search && filter.search.trim().length > 0) {
    conditions.push(`(name ILIKE $${idx} OR COALESCE(description, '') ILIKE $${idx})`);
    values.push(`%${filter.search.trim()}%`);
    idx++;
  }

  const result = await client.query(
    `SELECT id, restaurant_id, category_id, name, description, price, tax_rate, is_available, is_active, image_url, sort_order, created_at, updated_at
     FROM products
     WHERE ${conditions.join(' AND ')}
     ORDER BY sort_order ASC, name ASC`,
    values
  );

  return result.rows;
}

export async function updateProduct(
  client: PoolClient,
  id: string,
  updates: UpdateProductInput
): Promise<Product> {
  const ctx = await requireCtx(client);

  if (updates.category_id) {
    const catCheck = await client.query(
      `SELECT id FROM menu_categories WHERE id = $1 AND restaurant_id = $2`,
      [updates.category_id, ctx]
    );
    if (catCheck.rows.length === 0) {
      throw new NotFoundError('Categoría no encontrada');
    }
  }

  const setClauses: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (updates.category_id !== undefined) {
    setClauses.push(`category_id = $${idx++}`);
    values.push(updates.category_id);
  }
  if (updates.name !== undefined) {
    setClauses.push(`name = $${idx++}`);
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    setClauses.push(`description = $${idx++}`);
    values.push(updates.description);
  }
  if (updates.price !== undefined) {
    setClauses.push(`price = $${idx++}`);
    values.push(updates.price);
  }
  if (updates.tax_rate !== undefined) {
    setClauses.push(`tax_rate = $${idx++}`);
    values.push(updates.tax_rate);
  }
  if (updates.is_available !== undefined) {
    setClauses.push(`is_available = $${idx++}`);
    values.push(updates.is_available);
  }
  if (updates.image_url !== undefined) {
    setClauses.push(`image_url = $${idx++}`);
    values.push(updates.image_url);
  }
  if (updates.sort_order !== undefined) {
    setClauses.push(`sort_order = $${idx++}`);
    values.push(updates.sort_order);
  }

  if (setClauses.length === 0) {
    return getProductById(client, id);
  }

  setClauses.push('updated_at = NOW()');
  values.push(id, ctx);

  const result = await client.query(
    `UPDATE products
     SET ${setClauses.join(', ')}
     WHERE id = $${idx} AND restaurant_id = $${idx + 1}
     RETURNING id, restaurant_id, category_id, name, description, price, tax_rate, is_available, is_active, image_url, sort_order, created_at, updated_at`,
    values
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Producto no encontrado');
  }
  return result.rows[0];
}

export async function archiveProduct(client: PoolClient, id: string): Promise<void> {
  const ctx = await requireCtx(client);
  const result = await client.query(
    `UPDATE products
     SET is_active = FALSE, is_available = FALSE, updated_at = NOW()
     WHERE id = $1 AND restaurant_id = $2 AND is_active = TRUE
     RETURNING id`,
    [id, ctx]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError('Producto no encontrado');
  }
}

export async function setProductAvailability(
  client: PoolClient,
  id: string,
  isAvailable: boolean
): Promise<Product> {
  return updateProduct(client, id, { is_available: isAvailable });
}

/**
 * Registra el costo vigente de un producto en product_cost_history (D11),
 * cerrando el registro previo sin sobrescribir el historial.
 */
export async function recordProductCost(
  client: PoolClient,
  productId: string,
  input: { cost_amount: number; source?: string; created_by: string }
) {
  const ctx = await requireCtx(client);
  if (!Number.isFinite(input.cost_amount) || input.cost_amount < 0) {
    throw new ValidationError('El costo del producto debe ser mayor o igual a 0');
  }

  await getProductById(client, productId);

  const restRes = await client.query(`SELECT currency FROM restaurants WHERE id = $1`, [ctx]);
  const currency = restRes.rows[0]?.currency || 'MXN';

  await client.query(
    `UPDATE product_cost_history
     SET effective_to = NOW(), updated_at = NOW()
     WHERE restaurant_id = $1 AND product_id = $2 AND effective_to IS NULL`,
    [ctx, productId]
  );

  const res = await client.query(
    `INSERT INTO product_cost_history (restaurant_id, product_id, cost_amount, currency, source, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, restaurant_id, product_id, cost_amount, currency, effective_from, effective_to, source, created_by, created_at`,
    [ctx, productId, input.cost_amount, currency, input.source || 'ajuste_manual', input.created_by]
  );

  return res.rows[0];
}
