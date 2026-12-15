import { PoolClient } from 'pg';
import { assertTenantContext } from '../../shared/db/connection';
import { NotFoundError } from '../../shared/errors';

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
     RETURNING id, restaurant_id, category_id, name, description, price, tax_rate, is_available, image_url, sort_order, created_at, updated_at`,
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
    `SELECT id, restaurant_id, category_id, name, description, price, tax_rate, is_available, image_url, sort_order, created_at, updated_at
     FROM products
     WHERE id = $1 AND restaurant_id = $2`,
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
  const conditions: string[] = ['restaurant_id = $1'];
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
    `SELECT id, restaurant_id, category_id, name, description, price, tax_rate, is_available, image_url, sort_order, created_at, updated_at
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
     RETURNING id, restaurant_id, category_id, name, description, price, tax_rate, is_available, image_url, sort_order, created_at, updated_at`,
    values
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Producto no encontrado');
  }
  return result.rows[0];
}

export async function setProductAvailability(
  client: PoolClient,
  id: string,
  isAvailable: boolean
): Promise<Product> {
  return updateProduct(client, id, { is_available: isAvailable });
}
