-- Migración 004: Participantes de sesión (D13), división de cuenta (D12),
-- restricción de una sola sesión abierta por mesa y resolución segura de token QR.

-- ============================================================
-- 1. Garantía en BD: máximo una sesión abierta por mesa (D13)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_table_sessions_one_open_per_table
    ON table_sessions (table_id)
    WHERE status = 'open';

-- ============================================================
-- 2. Tabla: session_participants (múltiples clientes/dispositivos por sesión)
-- ============================================================
CREATE TABLE session_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES table_sessions(id) ON DELETE CASCADE,
    device_fingerprint VARCHAR(255) NOT NULL,
    participant_name VARCHAR(100),
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_session_participants_session_device UNIQUE (session_id, device_fingerprint)
);

CREATE INDEX idx_session_participants_restaurant ON session_participants(restaurant_id);
CREATE INDEX idx_session_participants_session_active ON session_participants(restaurant_id, session_id, is_active);
CREATE INDEX idx_session_participants_device_session ON session_participants(device_fingerprint, session_id);

-- ============================================================
-- 3. Tabla: order_item_participant_split (división de cuenta MVP, D12)
-- ============================================================
CREATE TABLE order_item_participant_split (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES session_participants(id) ON DELETE CASCADE,
    quantity_assigned NUMERIC(10,2) NOT NULL CHECK (quantity_assigned > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_order_item_participant_split UNIQUE (order_item_id, participant_id)
);

CREATE INDEX idx_order_item_split_restaurant ON order_item_participant_split(restaurant_id);
CREATE INDEX idx_order_item_split_item_participant ON order_item_participant_split(restaurant_id, order_item_id, participant_id);

-- ============================================================
-- 4. Propiedad, privilegios, RLS y FORCE RLS (D10)
-- ============================================================
ALTER TABLE session_participants OWNER TO saas_migrator;
ALTER TABLE order_item_participant_split OWNER TO saas_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    session_participants,
    order_item_participant_split
TO saas_app;

ALTER TABLE session_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_participants FORCE ROW LEVEL SECURITY;

ALTER TABLE order_item_participant_split ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_item_participant_split FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_session_participants ON session_participants
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

CREATE POLICY tenant_isolation_order_item_participant_split ON order_item_participant_split
    FOR ALL TO saas_app
    USING (restaurant_id = NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID);

-- ============================================================
-- 5. Función controlada para resolver token QR antes de conocer el tenant
-- ============================================================
-- Permite que el flujo público de escaneo QR descubra restaurant_id y table_id
-- únicamente mediante un token de alta entropía, sin otorgar lectura global a saas_app.
CREATE OR REPLACE FUNCTION app.resolve_qr_token(p_token TEXT)
RETURNS TABLE (
    qr_token_id UUID,
    restaurant_id UUID,
    table_id UUID,
    active BOOLEAN,
    expires_at TIMESTAMP WITH TIME ZONE,
    restaurant_status VARCHAR(32),
    table_status VARCHAR(32),
    table_name VARCHAR(100)
) AS $$
BEGIN
    IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        q.id AS qr_token_id,
        q.restaurant_id,
        q.table_id,
        q.active,
        q.expires_at,
        r.status AS restaurant_status,
        t.status AS table_status,
        t.name AS table_name
    FROM table_qr_tokens q
    JOIN restaurants r ON r.id = q.restaurant_id
    JOIN tables t ON t.id = q.table_id
    WHERE q.token = p_token
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Políticas mínimas de lectura para que saas_migrator (sin BYPASSRLS) pueda resolver tokens QR
-- dentro de la función SECURITY DEFINER app.resolve_qr_token().
CREATE POLICY qr_resolver_read_tokens ON table_qr_tokens
    FOR SELECT TO saas_migrator USING (true);
CREATE POLICY qr_resolver_read_restaurants ON restaurants
    FOR SELECT TO saas_migrator USING (true);
CREATE POLICY qr_resolver_read_tables ON tables
    FOR SELECT TO saas_migrator USING (true);

ALTER FUNCTION app.resolve_qr_token(TEXT) OWNER TO saas_migrator;
GRANT EXECUTE ON FUNCTION app.resolve_qr_token(TEXT) TO saas_app;

-- ============================================================
-- 6. Nota sobre propiedad de función app.set_tenant_context
-- ============================================================
COMMENT ON TABLE session_participants IS 'Participantes/dispositivos asociados a una sesión activa de mesa (D13).';
COMMENT ON TABLE order_item_participant_split IS 'Asignación de cantidades de un artículo de pedido a participantes (D12).';
COMMENT ON FUNCTION app.resolve_qr_token(TEXT) IS 'Resuelve un token QR opaco hacia restaurante y mesa sin exponer acceso cruzado a table_qr_tokens.';
