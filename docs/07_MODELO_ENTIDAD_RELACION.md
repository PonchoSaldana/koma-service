# Modelo entidad-relación corregido — Segunda iteración

Este documento define el modelo de dominio corregido y el ERD. Se prepara para **pagos parciales** y **división de cuentas** en versiones futuras sin reconstruir la base de datos.

---

## 1. Principios del modelo

- Cada restaurante es un tenant. Todas las tablas de datos de restaurante llevan `restaurant_id` y RLS.
- Una mesa puede tener sucesivas sesiones; en el MVP solo una sesión activa por mesa, pero múltiples clientes y dispositivos pueden asociarse a esa misma sesión (D13).
- Una sesión acumula varios pedidos.
- Una cuenta (`bill`) pertenece a una sesión y puede recibir varios pagos (pagos parciales).
- `bill_items` desacopla la cuenta de los pedidos, permitiendo reasignar artículos entre cuentas y dividir productos entre participantes (división de cuenta en MVP, D12).
- `session_participants` registra cada cliente/dispositivo asociado a una sesión activa (múltiples por mesa).
- `order_item_participant_split` permite asignar partes de un artículo de pedido a diferentes participantes para liquidación individual.
- Snapshots de nombre, precio e impuestos en `order_items` y `bill_items` para que cambios de catálogo no alteren ventas históricas.
- Costos históricos en `product_cost_history` para utilidad estimada sin alterar el pasado.
- Propinas opcionales registradas en `payments.tip_amount` / `tip_percentage`, separadas del consumo.
- Pedidos QR y de sala llegan directamente a la cola de cocina como pendientes de aceptación.
- Cancelaciones auditadas con `orders.cancelled_by`, `cancelled_at`, `cancellation_reason`.
- Tokens de acceso de sesión se revocan al cerrar la cuenta; el QR permanente de la mesa no se invalida (D13).

---

## 2. ERD (Mermaid)

```mermaid
erDiagram
    restaurants ||--o{ tables : "contiene"
    restaurants ||--o{ table_sessions : "alberga"
    restaurants ||--o{ orders : "propietario"
    restaurants ||--o{ bills : "emite"
    restaurants ||--o{ payments : "recibe"
    restaurants ||--o{ users : "miembros"
    restaurants ||--o{ restaurant_settings : "configura"
    restaurants ||--o{ product_cost_history : "registra"
    restaurants ||--o{ audit_logs : "audita"

    tables ||--o{ table_qr_tokens : "identifica"
    tables ||--o{ table_sessions : "tiene"

    table_qr_tokens ||--o{ table_sessions : "abre (vía token)"

    table_sessions ||--o{ orders : "acumula"
    table_sessions ||--o{ bills : "genera"
    table_sessions ||--o{ session_participants : "tiene"

    session_participants }o--|| order_item_participant_split : "recibe asignación"

    orders ||--o{ order_items : "contiene"
    order_items ||--o{ order_item_participant_split : "se divide entre participantes"
    products }o--|| order_items : "referencia (snapshot)"

    bills ||--o{ bill_items : "detalla"
    order_items ||--o{ bill_items : "puede dividirse en"
    bills ||--o{ payments : "cobra"
    payments ||--o{ refunds : "devuelve"

    subscription_plans ||--o{ subscriptions : "define"
    restaurants ||--o{ subscriptions : "posee"
    users ||--o{ restaurant_memberships : "pertenece"
    restaurants ||--o{ restaurant_memberships : "agrupa"
    roles ||--o{ restaurant_memberships : "asigna"
```

---

## 3. Definición de entidades y atributos esenciales

### 3.1 Plataforma (no tenant-scoped)

**users** (identidad de plataforma)
- id (PK, UUID)
- email (único)
- password_hash
- full_name
- phone (opcional)
- email_verified_at
- created_at, updated_at
- deleted_at (soft delete opcional)

**roles** (plataforma/restaurante)
- id (PK)
- name (ej. `platform_admin`, `restaurant_owner`, `restaurant_admin`, `waiter`, `kitchen`)
- scope (`platform` | `restaurant`)
- description

**subscription_plans** (planes comerciales globales)
- id (PK)
- code (único, ej. `starter`, `professional`, `enterprise`)
- name
- description
- price_monthly_cents
- currency (default `MXN`)
- trial_days
- is_active
- max_tables (entero, NULL = ilimitado)
- max_workers (entero, NULL = ilimitado)
- max_products (entero, NULL = ilimitado)
- features (JSONB, banderas funcionales: `reports`, `real_time`, `qr_download`, `multiple_locations`, ...)
- created_at, updated_at

### 3.2 Tenant (restaurante)

**restaurants**
- id (PK, UUID)
- name (razón social / nombre comercial)
- legal_name (opcional, futuro CFDI)
- rfc (opcional, futuro CFDI)
- email
- phone
- address
- currency (default `MXN`)
- timezone (default `America/Mexico_City`)
- status (`pending`, `active`, `suspended`, `cancelled`)
- slug (único, para subdominio o ruta)
- logo_url
- created_at, updated_at

**restaurant_settings**
- id (PK)
- restaurant_id (FK, unique)
- tax_included_in_prices (boolean, default true en México)
- default_tax_rate (decimal, ej. 0.16 IVA)
- receipt_footer (texto)
- require_waiter_approval (boolean)
- created_at, updated_at

**restaurant_memberships** (vincula usuario a restaurante con rol)
- id (PK)
- restaurant_id (FK)
- user_id (FK)
- role_id (FK)
- is_active
- created_at, updated_at

**tables**
- id (PK)
- restaurant_id (FK)
- name (ej. `Mesa 1`, `Terraza A`)
- code (código interno legible, no secuencial expuesto)
- capacity
- status (`active`, `inactive`, `maintenance`)
- current_session_id (opcional, FK a table_sessions, ayuda a consultar sesión activa)
- created_at, updated_at

**table_qr_tokens**
- id (PK)
- restaurant_id (FK)
- table_id (FK)
- token (único, alta entropía, URL-safe)
- active (boolean, default true)
- expires_at (nullable)
- revoked_at (nullable)
- revoked_by (nullable, FK users)
- rotated_from (nullable, FK table_qr_tokens, cadena de rotación)
- scan_count (integer, default 0)
- last_scanned_at (nullable)
- created_at, updated_at

**table_sessions** (sesión de consumo de una mesa)
- id (PK)
- restaurant_id (FK)
- table_id (FK)
- qr_token_id (nullable, FK table_qr_tokens, qué QR la abrió)
- device_fingerprint (nullable, huella del dispositivo cliente)
- opened_at (timestamp)
- closed_at (nullable)
- status (`open`, `closed`)
- subtotal (decimal snapshot de la sesión)
- tax_total (decimal)
- discount_total (decimal)
- total_amount (decimal)
- amount_paid (decimal)
- amount_pending (decimal, computed)
- closed_by (nullable, FK users)
- created_at, updated_at

**session_participants** (clientes/dispositivos asociados a una sesión activa de mesa)
- id (PK)
- restaurant_id (FK)
- session_id (FK, unique together with device_fingerprint)
- device_fingerprint (huella del dispositivo cliente)
- participant_name (opcional, nombre/apodo del participante, ej. "Cliente 1")
- joined_at (timestamp)
- last_activity_at (nullable)
- is_active (boolean, default true)
- created_at, updated_at

**order_item_participant_split** (asignación de partes de un artículo de pedido a participantes para división de cuenta)
- id (PK)
- restaurant_id (FK)
- order_item_id (FK)
- participant_id (FK a session_participants)
- quantity_assigned (decimal, cantidad asignada a este participante del artículo)
- created_at, updated_at

**orders** (pertenecen a una sesión)
- id (PK)
- restaurant_id (FK)
- session_id (FK)
- service_type (`dine_in` o `takeaway`; modalidad elegida para el pedido)
- waiter_id (nullable, FK users, quién tomó el pedido)
- approved_by (nullable, FK users, quién aprobó el pedido)
- approved_at (nullable, timestamp de aprobación)
- cancelled_by (nullable, FK users, quién autorizó la cancelación)
- cancelled_at (nullable, timestamp de cancelación)
- cancellation_reason (nullable, motivo de cancelación)
- status (`pending`, `accepted`, `in_preparing`, `ready`, `delivered`, `cancelled`)
- folio (código legible para cliente y cocina)
- subtotal, tax_total, discount_total, total_amount
- notes (observaciones del cliente)
- created_at, updated_at

**order_items** (snapshot del producto al momento del pedido)
- id (PK)
- order_id (FK)
- product_id (nullable, FK products, puede ser nulo si el producto se borró)
- product_name (snapshot)
- product_description (snapshot)
- unit_price (snapshot)
- tax_rate (snapshot, ej. 0.16)
- tax_amount (snapshot)
- discount_amount (snapshot)
- quantity (integer)
- cost_snapshot (decimal, costo del producto en ese momento, para utilidad estimada)
- notes (notas de cocina/modificaciones)
- status (`active`, `voided`, `refunded`)
- created_at, updated_at

**products** (catálogo del restaurante)
- id (PK)
- restaurant_id (FK)
- category_id (nullable, FK menu_categories)
- name
- description
- price (decimal)
- tax_rate (decimal, default del restaurante)
- is_available (boolean)
- is_active (boolean; FALSE archiva del menú sin borrar historial)
- image_url
- sort_order
- created_at, updated_at

**menu_categories**
- id (PK)
- restaurant_id (FK)
- name
- sort_order
- created_at, updated_at

### 3.3 Cuentas y pagos (modelo de cuentas corregido)

**bills** (cuentas / checks)
- id (PK)
- restaurant_id (FK)
- session_id (FK, única sesión origen en MVP; futuro: múltiples sesiones si se divide)
- status (`open`, `partially_paid`, `paid`, `voided`)
- opened_at (timestamp)
- closed_at (nullable)
- subtotal (decimal)
- discount_total (decimal)
- tax_total (decimal)
- total_amount (decimal)
- amount_paid (decimal, suma de pagos completados)
- amount_pending (decimal, computed: total - pagado)
- closed_by (nullable, FK users)
- created_at, updated_at

**bill_items** (desacopla cuenta de pedidos; permite división futura)
- id (PK)
- bill_id (FK)
- order_item_id (nullable, FK order_items, de qué pedido origen)
- product_name (snapshot)
- unit_price (snapshot)
- quantity (decimal)
- subtotal (decimal)
- tax_amount (snapshot)
- created_at, updated_at

**payments** (varios pagos por cuenta = pagos parciales)
- id (PK)
- restaurant_id (FK)
- bill_id (FK)
- amount (decimal)
- tip_amount (decimal, default 0, propina registrada en este pago)
- tip_percentage (nullable, porcentaje de propina aplicado)
- method (`cash`, `card`, `transfer`, `voucher`, `other`)
- received_by (nullable, FK users, empleado que recibió el pago/propina)
- status (`completed`, `voided`, `refunded`)
- idempotency_key (único, control de doble cobro)
- reference (opcional, referencia de terminal o comprobante)
- processed_by (FK users)
- processed_at (timestamp)
- created_at, updated_at

**refunds** (devoluciones vinculadas a un pago)
- id (PK)
- payment_id (FK)
- amount (decimal)
- reason
- created_by (FK users)
- created_at, updated_at

### 3.4 Modelo financiero (costos e utilidad estimada)

**product_cost_history** (costo histórico de productos, no se sobrescribe)
- id (PK)
- restaurant_id (FK)
- product_id (FK)
- cost_amount (decimal)
- currency (default MXN)
- effective_from (timestamp)
- effective_to (nullable, abierto mientras sea vigente)
- source (ej. `compra`, `ajuste_manual`)
- created_by (FK users)
- created_at, updated_at

### 3.5 Auditoría y comercial

**audit_logs**
- id (PK)
- restaurant_id (FK, nullable para eventos de plataforma)
- user_id (nullable, FK users)
- action (ej. `order_created`, `bill_closed`, `payment_recorded`, `qr_revoked`)
- entity_type
- entity_id
- old_values (JSONB)
- new_values (JSONB)
- created_at

**subscriptions** (estado de suscripción del restaurante)
- id (PK)
- restaurant_id (FK, único mientras esté vigente)
- plan_id (FK)
- status (`trial`, `active`, `past_due`, `grace`, `suspended`, `cancelled`, `expired`)
- started_at
- ends_at (nullable)
- trial_ends_at (nullable)
- cancelled_at (nullable)
- auto_renew (boolean)
- created_at, updated_at

---

## 4. Relaciones clave del modelo de cuentas

| Relación | Cardinalidad | Significado |
|---|---|---|
| Mesa → Sesión | 1:N (1 activa a la vez en MVP) | Una mesa acumula sesiones sucesivas; una sesión pertenece a una mesa |
| Sesión → Participantes | 1:N | Varios clientes/dispositivos pueden asociarse a una misma sesión activa (D13) |
| Sesión → Pedido | 1:N | Una sesión acumula varios pedidos |
| Pedido → Artículo de pedido | 1:N | Cada pedido tiene uno o más artículos con snapshot |
| Artículo de pedido → Participantes | 1:N | Un artículo se divide entre participantes mediante `order_item_participant_split` (división de cuenta, D12) |
| Sesión → Cuenta | 1:1 en MVP | Una cuenta por sesión; la cuenta cierra la sesión |
| Cuenta → Pago | 1:N | Varios pagos por cuenta (efectivo, tarjeta, parciales) |
| Pago → Devolución | 1:N | Un pago puede tener devoluciones |
| Cuenta → Ítem de cuenta | 1:N | Ítems de la cuenta; vinculan opcionalmente a artículos de pedido |
| Artículo de pedido → Ítem de cuenta | 1:N (futuro) | Permite dividir un artículo entre varias cuentas |

---

## 5. División de cuentas y pagos parciales (MVP)

División de cuenta es funcionalidad del MVP (D12), sin cambios de esquema futuros:

1. **Pagos parciales:** `bills.amount_paid` se actualiza con cada `payment.completed`; `amount_pending` es computado. Una cuenta puede quedar en `partially_paid` hasta que `amount_paid >= total_amount`.
2. **División de cuenta entre participantes:** `session_participants` registra cada cliente/dispositivo de una sesión. `order_item_participant_split` asigna partes de cada `order_item` a participantes, permitiendo que cada persona pague solo por lo que consumió. La suma de `quantity_assigned` por `order_item` no debe exceder la `quantity` del `order_item`.
3. **Pagos por importe personalizado:** permitidos siempre que no generen inconsistencias (suma de pagos asignados ≤ total de la cuenta).
4. **Idempotencia:** `payments.idempotency_key` evita doble cobro de un mismo concepto.
5. **Trazabilidad:** `audit_logs` registra asignaciones de productos a participantes, pagos y ajustes de división.
6. No se toca la estructura de `orders` ni `order_items` para soportar división; `bill_items.order_item_id` sigue siendo nullable.

---

## 6. Índices recomendados (performance + RLS)

- `(restaurant_id, id)` en todas las tablas tenant (soporte a RLS y joins).
- `table_qr_tokens(token)` único.
- `table_sessions(restaurant_id, table_id, status)` para consulta de sesión activa.
- `orders(restaurant_id, session_id, status, created_at)` para cocina y mesero.
- `bills(restaurant_id, session_id, status, opened_at)`.
- `payments(restaurant_id, bill_id, idempotency_key)`.
- `session_participants(restaurant_id, session_id, is_active)` y `session_participants(device_fingerprint, session_id)`.
- `order_item_participant_split(restaurant_id, order_item_id, participant_id)`.

---

## 7. Datos globales vs. datos de restaurante

| Global (plataforma) | De restaurante (tenant) |
|---|---|
| users, roles, subscription_plans | restaurants, tables, table_qr_tokens, table_sessions |
| restaurant_memberships (vinculación) | orders, order_items, bills, bill_items, payments |
| audit_logs (eventos de plataforma) | products, menu_categories, product_cost_history |
| subscriptions | restaurant_settings, refunds |
