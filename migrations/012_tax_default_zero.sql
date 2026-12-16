-- Los restaurantes nuevos empiezan sin impuesto; la tasa activa de cada tenant
-- existente se conserva para no cambiar su configuración de manera global.
-- Los snapshots de order_items y bill_items existentes tampoco se modifican.
ALTER TABLE products
    ALTER COLUMN tax_rate SET DEFAULT 0.0000;

ALTER TABLE restaurant_settings
    ALTER COLUMN default_tax_rate SET DEFAULT 0.0000;
