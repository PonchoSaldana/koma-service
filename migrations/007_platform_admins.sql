-- Migración 007: Operadores globales de plataforma (platform_admin)
-- Mantiene separados los usuarios de plataforma de los usuarios/trabajadores de restaurantes (AGENTS.md regla 7).

CREATE TABLE IF NOT EXISTS platform_admins (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

ALTER TABLE platform_admins OWNER TO saas_migrator;

CREATE OR REPLACE FUNCTION app.is_platform_admin(p_user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    IF p_user_id IS NULL THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM platform_admins pa
        JOIN users u ON u.id = pa.user_id
        WHERE pa.user_id = p_user_id
          AND pa.is_active = TRUE
          AND u.deleted_at IS NULL
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.is_platform_admin(UUID) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.is_platform_admin(UUID) TO saas_app;
