-- Migración 006: Onboarding self-registration (D2), verificación de email,
-- planes por defecto y funciones controladas para alta y administración SaaS.

-- ============================================================
-- 1. Plan inicial por defecto (idempotente)
-- ============================================================
INSERT INTO subscription_plans (code, name, description, price_monthly_cents, currency, trial_days, is_active, max_tables, max_workers, max_products, features)
VALUES
    ('starter', 'Starter', 'Plan inicial para piloto en salón', 0, 'MXN', 14, TRUE, 15, 10, 100, '{"reports": true, "real_time": true, "qr_download": true}'::jsonb),
    ('professional', 'Profesional', 'Plan para restaurantes en crecimiento', 79900, 'MXN', 14, TRUE, 50, 40, 500, '{"reports": true, "real_time": true, "qr_download": true, "multiple_locations": false}'::jsonb)
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- 2. Tabla: email_verification_tokens (D2)
-- ============================================================
CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    token VARCHAR(255) NOT NULL UNIQUE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_email_verif_token ON email_verification_tokens(token);
CREATE INDEX idx_email_verif_user ON email_verification_tokens(user_id);

ALTER TABLE email_verification_tokens OWNER TO saas_migrator;
GRANT SELECT, INSERT, UPDATE ON email_verification_tokens TO saas_app;
GRANT INSERT, UPDATE ON users TO saas_app;
GRANT INSERT, UPDATE ON subscription_plans TO saas_app;

-- ============================================================
-- 3. Políticas mínimas para saas_migrator en funciones SECURITY DEFINER
-- ============================================================
CREATE POLICY onboard_migrator_restaurants ON restaurants FOR ALL TO saas_migrator USING (true) WITH CHECK (true);
CREATE POLICY onboard_migrator_settings ON restaurant_settings FOR ALL TO saas_migrator USING (true) WITH CHECK (true);
CREATE POLICY onboard_migrator_memberships ON restaurant_memberships FOR ALL TO saas_migrator USING (true) WITH CHECK (true);
CREATE POLICY onboard_migrator_subscriptions ON subscriptions FOR ALL TO saas_migrator USING (true) WITH CHECK (true);
CREATE POLICY onboard_migrator_audit ON audit_logs FOR ALL TO saas_migrator USING (true) WITH CHECK (true);

-- ============================================================
-- 4. Función controlada: alta de restaurante + owner + suscripción prueba (D2)
-- ============================================================
CREATE OR REPLACE FUNCTION app.onboard_restaurant(
    p_restaurant_name VARCHAR(255),
    p_slug VARCHAR(255),
    p_restaurant_email VARCHAR(255),
    p_address TEXT,
    p_currency VARCHAR(3),
    p_timezone VARCHAR(64),
    p_owner_email VARCHAR(255),
    p_owner_password_hash VARCHAR(255),
    p_owner_full_name VARCHAR(255),
    p_verification_token VARCHAR(255),
    p_initial_status VARCHAR(32) DEFAULT 'pending',
    p_plan_code VARCHAR(100) DEFAULT 'starter'
)
RETURNS TABLE (
    restaurant_id UUID,
    user_id UUID,
    subscription_id UUID,
    status VARCHAR(32)
) AS $$
DECLARE
    v_restaurant_id UUID;
    v_user_id UUID;
    v_role_id UUID;
    v_plan_id UUID;
    v_trial_days INTEGER;
    v_subscription_id UUID;
BEGIN
    SELECT id INTO v_role_id FROM roles WHERE name = 'restaurant_owner' LIMIT 1;
    IF v_role_id IS NULL THEN
        RAISE EXCEPTION 'Rol restaurant_owner no existe';
    END IF;

    SELECT id, trial_days INTO v_plan_id, v_trial_days
    FROM subscription_plans
    WHERE code = COALESCE(NULLIF(p_plan_code, ''), 'starter') AND is_active = TRUE
    LIMIT 1;
    IF v_plan_id IS NULL THEN
        RAISE EXCEPTION 'Plan de suscripción no encontrado';
    END IF;

    INSERT INTO restaurants (name, email, address, currency, timezone, status, slug)
    VALUES (
        p_restaurant_name,
        p_restaurant_email,
        p_address,
        COALESCE(NULLIF(p_currency, ''), 'MXN'),
        COALESCE(NULLIF(p_timezone, ''), 'America/Mexico_City'),
        p_initial_status,
        p_slug
    )
    RETURNING id INTO v_restaurant_id;

    INSERT INTO restaurant_settings (restaurant_id, tax_included_in_prices, default_tax_rate, require_waiter_approval)
    VALUES (v_restaurant_id, TRUE, 0.1600, TRUE);

    INSERT INTO users (email, password_hash, full_name, email_verified_at)
    VALUES (
        LOWER(p_owner_email),
        p_owner_password_hash,
        p_owner_full_name,
        CASE WHEN p_initial_status = 'active' THEN NOW() ELSE NULL END
    )
    RETURNING id INTO v_user_id;

    INSERT INTO restaurant_memberships (restaurant_id, user_id, role_id, is_active)
    VALUES (v_restaurant_id, v_user_id, v_role_id, TRUE);

    INSERT INTO subscriptions (restaurant_id, plan_id, status, started_at, trial_ends_at, auto_renew)
    VALUES (
        v_restaurant_id,
        v_plan_id,
        'trial',
        NOW(),
        NOW() + make_interval(days => COALESCE(v_trial_days, 14)),
        FALSE
    )
    RETURNING id INTO v_subscription_id;

    IF p_verification_token IS NOT NULL AND p_initial_status = 'pending' THEN
        INSERT INTO email_verification_tokens (user_id, restaurant_id, token, expires_at)
        VALUES (v_user_id, v_restaurant_id, p_verification_token, NOW() + INTERVAL '24 hours');
    END IF;

    INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, new_values)
    VALUES (
        v_restaurant_id,
        v_user_id,
        'restaurant_registered',
        'restaurant',
        v_restaurant_id,
        jsonb_build_object('status', p_initial_status, 'plan_code', p_plan_code)
    );

    RETURN QUERY SELECT v_restaurant_id, v_user_id, v_subscription_id, p_initial_status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.onboard_restaurant(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.onboard_restaurant(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO saas_app;

-- ============================================================
-- 5. Función controlada: verificar email y activar restaurante (D2)
-- ============================================================
CREATE OR REPLACE FUNCTION app.verify_restaurant_email(p_token VARCHAR(255))
RETURNS TABLE (
    restaurant_id UUID,
    user_id UUID,
    verified BOOLEAN
) AS $$
#variable_conflict use_column
DECLARE
    v_tok RECORD;
BEGIN
    SELECT evt.id, evt.user_id, evt.restaurant_id, evt.expires_at, evt.used_at
    INTO v_tok
    FROM email_verification_tokens evt
    WHERE evt.token = p_token
    LIMIT 1;

    IF v_tok IS NULL OR v_tok.used_at IS NOT NULL OR v_tok.expires_at < NOW() THEN
        RETURN;
    END IF;

    UPDATE email_verification_tokens SET used_at = NOW() WHERE id = v_tok.id;
    UPDATE users SET email_verified_at = NOW(), updated_at = NOW() WHERE id = v_tok.user_id;
    UPDATE restaurants SET status = 'active', updated_at = NOW() WHERE id = v_tok.restaurant_id AND status = 'pending';

    INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, new_values)
    VALUES (v_tok.restaurant_id, v_tok.user_id, 'restaurant_email_verified', 'restaurant', v_tok.restaurant_id, '{"status": "active"}'::jsonb);

    RETURN QUERY SELECT v_tok.restaurant_id, v_tok.user_id, TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.verify_restaurant_email(VARCHAR) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.verify_restaurant_email(VARCHAR) TO saas_app;

-- ============================================================
-- 6. Funciones controladas para panel SaaS (platform_admin)
-- ============================================================
CREATE OR REPLACE FUNCTION app.platform_set_restaurant_status(
    p_restaurant_id UUID,
    p_status VARCHAR(32),
    p_actor_user_id UUID
)
RETURNS TABLE (
    restaurant_id UUID,
    status VARCHAR(32)
) AS $$
#variable_conflict use_column
BEGIN
    UPDATE restaurants
    SET status = p_status, updated_at = NOW()
    WHERE id = p_restaurant_id;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF p_status = 'suspended' THEN
        UPDATE subscriptions SET status = 'suspended', updated_at = NOW() WHERE restaurant_id = p_restaurant_id;
    ELSIF p_status = 'active' THEN
        UPDATE subscriptions SET status = 'active', updated_at = NOW() WHERE restaurant_id = p_restaurant_id AND status = 'suspended';
    END IF;

    INSERT INTO audit_logs (restaurant_id, user_id, action, entity_type, entity_id, new_values)
    VALUES (p_restaurant_id, p_actor_user_id, 'platform_restaurant_status_changed', 'restaurant', p_restaurant_id, jsonb_build_object('status', p_status));

    RETURN QUERY SELECT p_restaurant_id, p_status;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.platform_set_restaurant_status(UUID, VARCHAR, UUID) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.platform_set_restaurant_status(UUID, VARCHAR, UUID) TO saas_app;

CREATE OR REPLACE FUNCTION app.platform_aggregated_metrics()
RETURNS TABLE (
    total_restaurants BIGINT,
    active_restaurants BIGINT,
    pending_restaurants BIGINT,
    suspended_restaurants BIGINT,
    total_users BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        (SELECT COUNT(*) FROM restaurants)::BIGINT,
        (SELECT COUNT(*) FROM restaurants WHERE status = 'active')::BIGINT,
        (SELECT COUNT(*) FROM restaurants WHERE status = 'pending')::BIGINT,
        (SELECT COUNT(*) FROM restaurants WHERE status = 'suspended')::BIGINT,
        (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL)::BIGINT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.platform_aggregated_metrics() OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.platform_aggregated_metrics() TO saas_app;
