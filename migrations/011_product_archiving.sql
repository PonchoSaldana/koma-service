-- Migración 011: archivado lógico de productos del menú.
-- Mantiene los snapshots históricos de pedidos y costos al quitar un platillo del catálogo.

ALTER TABLE products
    ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX idx_products_restaurant_active_available
    ON products (restaurant_id, is_active, is_available, sort_order);

COMMENT ON COLUMN products.is_active IS
    'FALSE archiva el producto del catálogo sin modificar snapshots históricos de pedidos.';
