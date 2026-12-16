-- Migración 008: Listado controlado de restaurantes para el panel Superadmin (platform_admin)
-- Expone únicamente datos comerciales/de estado (sin órdenes, cuentas ni datos operativos sensibles).

CREATE OR REPLACE FUNCTION app.platform_list_restaurants()
RETURNS TABLE (
    id UUID,
    name VARCHAR(255),
    email VARCHAR(255),
    slug VARCHAR(255),
    status VARCHAR(32),
    currency VARCHAR(3),
    plan_name VARCHAR(255),
    subscription_status VARCHAR(32),
    created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        r.id,
        r.name,
        r.email,
        r.slug,
        r.status,
        r.currency,
        COALESCE(sp.name, 'Sin plan')::VARCHAR(255) AS plan_name,
        COALESCE(s.status, 'none')::VARCHAR(32) AS subscription_status,
        r.created_at
    FROM restaurants r
    LEFT JOIN subscriptions s ON s.restaurant_id = r.id
    LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
    ORDER BY
        CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
        r.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.platform_list_restaurants() OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.platform_list_restaurants() TO saas_app;
