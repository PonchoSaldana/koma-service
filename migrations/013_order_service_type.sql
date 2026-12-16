-- Modalidad de servicio por pedido. Los pedidos existentes se consideran consumo en mesa.
ALTER TABLE orders
    ADD COLUMN service_type VARCHAR(16) NOT NULL DEFAULT 'dine_in';

ALTER TABLE orders
    ADD CONSTRAINT orders_service_type_check
    CHECK (service_type IN ('dine_in', 'takeaway'));
