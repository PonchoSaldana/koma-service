-- Mensajes públicos de contacto visibles únicamente para operadores Koma.
CREATE TABLE contact_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(32),
    restaurant_name VARCHAR(180),
    message TEXT NOT NULL,
    consent_to_contact BOOLEAN NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'read', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contact_messages_status_created
    ON contact_messages (status, created_at DESC);

ALTER TABLE contact_messages OWNER TO saas_migrator;
ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages FORCE ROW LEVEL SECURITY;

CREATE POLICY contact_messages_migrator_access ON contact_messages
    FOR ALL TO saas_migrator USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE contact_messages FROM PUBLIC, saas_app;

CREATE OR REPLACE FUNCTION app.submit_contact_message(
    p_full_name VARCHAR(120),
    p_email VARCHAR(255),
    p_phone VARCHAR(32),
    p_restaurant_name VARCHAR(180),
    p_message TEXT,
    p_consent_to_contact BOOLEAN
)
RETURNS TABLE (id UUID, created_at TIMESTAMP WITH TIME ZONE)
AS $$
DECLARE
    v_id UUID;
    v_created_at TIMESTAMP WITH TIME ZONE;
BEGIN
    IF p_consent_to_contact IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'Se requiere consentimiento de contacto' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.contact_messages AS cm (
        full_name, email, phone, restaurant_name, message, consent_to_contact
    ) VALUES (
        BTRIM(p_full_name), LOWER(BTRIM(p_email)), NULLIF(BTRIM(p_phone), ''),
        NULLIF(BTRIM(p_restaurant_name), ''), BTRIM(p_message), p_consent_to_contact
    )
    RETURNING cm.id, cm.created_at
    INTO v_id, v_created_at;

    RETURN QUERY SELECT v_id, v_created_at;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.submit_contact_message(VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN)
    OWNER TO saas_migrator;
REVOKE ALL ON FUNCTION app.submit_contact_message(VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.submit_contact_message(VARCHAR, VARCHAR, VARCHAR, VARCHAR, TEXT, BOOLEAN) TO saas_app;

CREATE OR REPLACE FUNCTION app.platform_list_contact_messages(p_actor_user_id UUID)
RETURNS TABLE (
    id UUID,
    full_name VARCHAR(120),
    email VARCHAR(255),
    phone VARCHAR(32),
    restaurant_name VARCHAR(180),
    message TEXT,
    status VARCHAR(16),
    created_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE
)
AS $$
BEGIN
    IF NOT app.is_platform_admin(p_actor_user_id) THEN
        RAISE EXCEPTION 'Acceso restringido a administradores de plataforma' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT cm.id, cm.full_name, cm.email, cm.phone, cm.restaurant_name,
           cm.message, cm.status, cm.created_at, cm.updated_at
    FROM public.contact_messages cm
    ORDER BY cm.created_at DESC
    LIMIT 250;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.platform_list_contact_messages(UUID) OWNER TO saas_migrator;
REVOKE ALL ON FUNCTION app.platform_list_contact_messages(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.platform_list_contact_messages(UUID) TO saas_app;

CREATE OR REPLACE FUNCTION app.platform_update_contact_message(
    p_message_id UUID,
    p_status VARCHAR(16),
    p_actor_user_id UUID
)
RETURNS TABLE (id UUID, status VARCHAR(16), updated_at TIMESTAMP WITH TIME ZONE)
AS $$
DECLARE
    v_old_status VARCHAR(16);
    v_updated public.contact_messages%ROWTYPE;
BEGIN
    IF NOT app.is_platform_admin(p_actor_user_id) THEN
        RAISE EXCEPTION 'Acceso restringido a administradores de plataforma' USING ERRCODE = '42501';
    END IF;
    IF p_status IS NULL OR p_status NOT IN ('new', 'read', 'closed') THEN
        RAISE EXCEPTION 'Estado de mensaje inválido' USING ERRCODE = '22023';
    END IF;

    SELECT cm.status INTO v_old_status
    FROM public.contact_messages cm
    WHERE cm.id = p_message_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    UPDATE public.contact_messages cm
    SET status = p_status, updated_at = NOW()
    WHERE cm.id = p_message_id
    RETURNING cm.* INTO v_updated;

    INSERT INTO public.audit_logs (
        restaurant_id, user_id, action, entity_type, entity_id, old_values, new_values
    ) VALUES (
        NULL, p_actor_user_id, 'platform_contact_message_status_changed', 'contact_message', p_message_id,
        jsonb_build_object('status', v_old_status), jsonb_build_object('status', p_status)
    );

    RETURN QUERY SELECT v_updated.id, v_updated.status, v_updated.updated_at;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

ALTER FUNCTION app.platform_update_contact_message(UUID, VARCHAR, UUID) OWNER TO saas_migrator;
REVOKE ALL ON FUNCTION app.platform_update_contact_message(UUID, VARCHAR, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.platform_update_contact_message(UUID, VARCHAR, UUID) TO saas_app;
