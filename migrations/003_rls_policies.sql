-- Migración 003: Row Level Security (RLS) y roles de base de datos
-- Estrategia: esquema compartido, columna restaurant_id, RLS habilitada en todas las tablas de tenant.
-- El rol de aplicación NO es propietario de las tablas y NO tiene BYPASSRLS.

-- ============================================================
-- 1. Roles de base de datos
-- ==========================================================--

-- Rol propietario de las tablas (usado solo por migraciones, nunca por la app)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'saas_migrator') THEN
        CREATE ROLE saas_migrator LOGIN PASSWORD 'change_me_in_production';
    END IF;
END
$$;

-- Rol de aplicación (usa la app para conectarse; NO es propietario, NO tiene BYPASSRLS)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'saas_app') THEN
        CREATE ROLE saas_app LOGIN PASSWORD 'change_me_in_production' NOBYPASSRLS;
    END IF;
END
$$;

-- Conceder privilegios mínimos al rol de aplicación
-- Railway and other managed PostgreSQL services may use a database name other
-- than saas_restaurants. Resolve the current database instead of hard-coding it.
DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO saas_app', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO saas_app;

-- ============================================================
-- 2. Transferir propiedad de tablas a saas_migrator
-- ==========================================================--
-- Las tablas de plataforma y de tenant pasan a ser propiedad de saas_migrator.
-- Así, saas_app no es propietario y RLS se aplica sobre él.

ALTER TABLE users OWNER TO saas_migrator;
ALTER TABLE roles OWNER TO saas_migrator;
ALTER TABLE subscription_plans OWNER TO saas_migrator;

ALTER TABLE restaurants OWNER TO saas_migrator;
ALTER TABLE restaurant_settings OWNER TO saas_migrator;
ALTER TABLE restaurant_memberships OWNER TO saas_migrator;
ALTER TABLE tables OWNER TO saas_migrator;
ALTER TABLE table_qr_tokens OWNER TO saas_migrator;
ALTER TABLE table_sessions OWNER TO saas_migrator;
ALTER TABLE orders OWNER TO saas_migrator;
ALTER TABLE order_items OWNER TO saas_migrator;
ALTER TABLE bills OWNER TO saas_migrator;
ALTER TABLE bill_items OWNER TO saas_migrator;
ALTER TABLE payments OWNER TO saas_migrator;
ALTER TABLE refunds OWNER TO saas_migrator;
ALTER TABLE product_cost_history OWNER TO saas_migrator;
ALTER TABLE subscriptions OWNER TO saas_migrator;
ALTER TABLE audit_logs OWNER TO saas_migrator;

-- Conceder privilegios de lectura/escritura a saas_app sobre tablas de tenant
GRANT SELECT, INSERT, UPDATE, DELETE ON
    restaurants, restaurant_settings, restaurant_memberships, tables,
    table_qr_tokens, table_sessions, orders, order_items, bills,
    bill_items, payments, refunds, product_cost_history, subscriptions,
    audit_logs
TO saas_app;

-- Conceder privilegios sobre secuencias
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO saas_app;

-- Conceder privilegios de lectura sobre tablas de plataforma (para saas_app)
GRANT SELECT ON users, roles, subscription_plans TO saas_app;

-- ============================================================
-- 3. Función de ayuda para establecer el contexto de tenant
-- ==========================================================--

-- Esquema auxiliar para funciones de contexto de aplicación
CREATE SCHEMA IF NOT EXISTS app;
GRANT USAGE ON SCHEMA app TO saas_app;

-- Función para establecer el restaurant_id en el contexto de la transacción actual.
-- Usa set_config(..., true) para que el contexto dure solo la transacción y sea seguro con PgBouncer.
CREATE OR REPLACE FUNCTION app.set_tenant_context(p_restaurant_id UUID)
RETURNS VOID AS $$
BEGIN
    IF p_restaurant_id IS NULL THEN
        RAISE EXCEPTION 'restaurant_id no puede ser NULL al establecer contexto de tenant';
    END IF;
    PERFORM set_config('app.current_restaurant_id', p_restaurant_id::text, true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Conceder ejecución de la función a saas_app
GRANT EXECUTE ON FUNCTION app.set_tenant_context(UUID) TO saas_app;

-- ============================================================
-- 4. Habilitar RLS en todas las tablas de tenant
-- ==========================================================--

ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_cost_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- FORCE RLS activado en todas las tablas multi-tenant (decisión D10 aprobada).
ALTER TABLE restaurants FORCE ROW LEVEL SECURITY;
ALTER TABLE restaurant_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE restaurant_memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE tables FORCE ROW LEVEL SECURITY;
ALTER TABLE table_qr_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE table_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE orders FORCE ROW LEVEL SECURITY;
ALTER TABLE order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE bills FORCE ROW LEVEL SECURITY;
ALTER TABLE bill_items FORCE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE product_cost_history FORCE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- ============================================================
-- 5. Políticas RLS por tabla
-- ==========================================================--

-- Política genérica: solo filas del restaurante en el contexto actual
CREATE POLICY tenant_isolation_restaurants ON restaurants
    FOR ALL TO saas_app
    USING (id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_restaurant_settings ON restaurant_settings
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_restaurant_memberships ON restaurant_memberships
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_tables ON tables
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_table_qr_tokens ON table_qr_tokens
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_table_sessions ON table_sessions
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_orders ON orders
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_order_items ON order_items
    FOR ALL TO saas_app
    USING (
        EXISTS (
            SELECT 1 FROM orders o
            WHERE o.id = order_items.order_id
              AND o.restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID
        )
    );

CREATE POLICY tenant_isolation_bills ON bills
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_bill_items ON bill_items
    FOR ALL TO saas_app
    USING (
        EXISTS (
            SELECT 1 FROM bills b
            WHERE b.id = bill_items.bill_id
              AND b.restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID
        )
    );

CREATE POLICY tenant_isolation_payments ON payments
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_refunds ON refunds
    FOR ALL TO saas_app
    USING (
        EXISTS (
            SELECT 1 FROM payments p
            WHERE p.id = refunds.payment_id
              AND p.restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID
        )
    );

CREATE POLICY tenant_isolation_product_cost_history ON product_cost_history
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_subscriptions ON subscriptions
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

-- audit_logs permite restaurant_id NULL (eventos de plataforma sin restaurante específico)
CREATE POLICY tenant_isolation_audit_logs ON audit_logs
    FOR ALL TO saas_app
    USING (
        restaurant_id IS NULL
        OR restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID
    );

-- ============================================================
-- 6. Comentarios de documentación
-- ==========================================================--

COMMENT ON TABLE restaurants IS 'Tabla de tenant con RLS. Todas las consultas deben establecer app.current_restaurant_id.';
COMMENT ON POLICY tenant_isolation_orders ON orders IS 'Aísla órdenes por restaurant_id usando el contexto de transacción app.current_restaurant_id.';
