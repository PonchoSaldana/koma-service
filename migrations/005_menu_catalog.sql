-- Migración 005: Catálogo de menú (menu_categories, products), roles base
-- y función segura para resolver membresías al iniciar sesión de personal.

-- ============================================================
-- 1. Roles base del sistema (idempotente)
-- ============================================================
INSERT INTO roles (name, scope, description) VALUES
    ('platform_admin', 'platform', 'Administrador global de la plataforma SaaS'),
    ('restaurant_owner', 'restaurant', 'Propietario del restaurante'),
    ('restaurant_admin', 'restaurant', 'Administrador operativo del restaurante'),
    ('waiter', 'restaurant', 'Mesero / atención en salón'),
    ('kitchen', 'restaurant', 'Personal de cocina')
ON CONFLICT (name) DO NOTHING;

-- ============================================================
-- 2. Tabla: menu_categories
-- ============================================================
CREATE TABLE menu_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_menu_categories_restaurant ON menu_categories(restaurant_id);
CREATE INDEX idx_menu_categories_restaurant_order ON menu_categories(restaurant_id, sort_order, name);

-- ============================================================
-- 3. Tabla: products
-- ============================================================
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    category_id UUID REFERENCES menu_categories(id) ON DELETE SET NULL,
    name VARCHAR(180) NOT NULL,
    description TEXT,
    price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
    tax_rate NUMERIC(5,4) NOT NULL DEFAULT 0.1600 CHECK (tax_rate >= 0 AND tax_rate <= 1),
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    image_url TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_restaurant ON products(restaurant_id);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_restaurant_available ON products(restaurant_id, is_available, sort_order);

-- ============================================================
-- 4. Propiedad, privilegios, RLS y FORCE RLS (D10)
-- ============================================================
ALTER TABLE menu_categories OWNER TO saas_migrator;
ALTER TABLE products OWNER TO saas_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    menu_categories,
    products
TO saas_app;

ALTER TABLE menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_categories FORCE ROW LEVEL SECURITY;

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_menu_categories ON menu_categories
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_products ON products
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

-- ============================================================
-- 5. Función controlada para obtener membresías activas en login
-- ============================================================
-- Permite que el login de personal resuelva el restaurant_id y rol desde la BD
-- sin confiar en identificadores enviados por el navegador (AGENTS.md regla 5).
CREATE POLICY membership_resolver_read ON restaurant_memberships
    FOR SELECT TO saas_migrator USING (true);

CREATE OR REPLACE FUNCTION app.get_user_memberships(p_user_id UUID)
RETURNS TABLE (
    restaurant_id UUID,
    restaurant_name VARCHAR(255),
    restaurant_status VARCHAR(32),
    role_name VARCHAR(100)
) AS $$
BEGIN
    IF p_user_id IS NULL THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        m.restaurant_id,
        r.name AS restaurant_name,
        r.status AS restaurant_status,
        ro.name AS role_name
    FROM restaurant_memberships m
    JOIN restaurants r ON r.id = m.restaurant_id
    JOIN roles ro ON ro.id = m.role_id
    WHERE m.user_id = p_user_id
      AND m.is_active = TRUE
    ORDER BY m.created_at ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.get_user_memberships(UUID) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.get_user_memberships(UUID) TO saas_app;

COMMENT ON TABLE menu_categories IS 'Categorías del menú por restaurante con RLS y FORCE RLS.';
COMMENT ON TABLE products IS 'Productos del menú por restaurante con RLS y FORCE RLS.';
COMMENT ON FUNCTION app.get_user_memberships(UUID) IS 'Resuelve membresías activas de un usuario autenticado durante login sin otorgar lectura global a saas_app.';
