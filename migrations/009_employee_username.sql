-- Migración 009: Soporte de nombre de usuario (username) para empleados de restaurante
-- Permite que el encargado dé de alta meseros y cocineros solo con usuario y contraseña.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS username VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower
    ON users (LOWER(username))
    WHERE username IS NOT NULL;
