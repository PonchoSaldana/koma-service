-- Migración 010: Plan único comercial de Koma ($799 MXN/mes)

INSERT INTO subscription_plans (code, name, description, price_monthly_cents, currency, trial_days, is_active, max_tables, max_workers, max_products, features)
VALUES
    ('koma_mensual', 'Plan Koma Mensual', 'Acceso completo para restaurante: menú QR, pedidos, cocina, cuentas y reportes', 79900, 'MXN', 0, TRUE, NULL, NULL, NULL, '{"reports": true, "real_time": true, "qr_download": true}'::jsonb)
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    price_monthly_cents = 79900,
    trial_days = 0,
    is_active = TRUE,
    updated_at = NOW();

UPDATE subscription_plans
SET is_active = FALSE, updated_at = NOW()
WHERE code IN ('starter', 'professional');
