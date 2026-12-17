# Backlog actualizado — Segunda iteración

Backlog priorizado por épicas e historias de usuario (P0 = indispensable para el piloto MVP, P1 = importante post-piloto, P2 = futuro). Son historias de planeación con criterios de aceptación comprobables. No hay fechas comprometidas.

---

## Epic 1: Plataforma y multi-tenant (fundación)

**Objetivo:** dar de alta restaurantes, aislar sus datos y administrar usuarios.

### HU-1.1 Registro de restaurante (self-registration) — P0
Como propietario de un restaurante, quiero registrar mi restaurante en la plataforma para comenzar a usarla.
- Criterios de aceptación:
  1. El formulario captura nombre, email, dirección, moneda y zona horaria.
  2. Al enviar, se crea el restaurante con estado `pending`/`trial` y una suscripción en prueba.
  3. Se crea el primer usuario con rol `restaurant_owner` vinculado al restaurante.
  4. No se requiere correo ni SMTP para crear el registro.
  5. El restaurante queda `pending`; el Superadmin lo activa antes de permitir el acceso.

### HU-1.2 Alta manual de restaurante desde el panel SaaS — P0
Como administrador de plataforma, quiero crear un restaurante y su primer administrador para incorporar clientes de forma asistida.
- Criterios de aceptación:
  1. El panel SaaS permite crear restaurante y asignar primer administrador.
  2. El restaurante queda asociado al administrador creado.
  3. El evento queda registrado en auditoría.

### HU-1.3 Gestión de membresías y roles de trabajadores — P0
Como administrador de restaurante, quiero invitar y editar trabajadores con roles dentro de mi restaurante.
- Criterios de aceptación:
  1. Se crea membresía explícita (`restaurant_memberships`) entre usuario y restaurante con rol.
  2. Un trabajador solo ve datos del restaurante de su membresía activa.
  3. No se concede acceso por conocer un `restaurant_id`.

### HU-1.4 Aislamiento multi-tenant con RLS — P0
Como arquitecto, quiero que ningún restaurante pueda leer ni modificar datos de otro.
- Criterios de aceptación:
  1. Todas las tablas de tenant tienen `restaurant_id` y RLS habilitada.
  2. Prueba automatizada: con contexto de restaurante A, lectura de datos de B devuelve vacío/error.
  3. Prueba automatizada: con contexto de A, escritura sobre datos de B afecta 0 filas.
  4. El contexto de restaurante se establece por transacción (`SET LOCAL`) y no persiste entre conexiones del pool.

---

## Epic 2: QR, mesas y sesiones (operación en salón)

### HU-2.1 Administración de mesas y QR — P0
Como administrador de restaurante, quiero crear mesas y generar sus códigos QR para imprimir y colocar.
- Criterios de aceptación:
  1. Se crea mesa con nombre, código interno y capacidad.
  2. Se genera token QR aleatorio de alta entropía (no ID secuencial).
  3. Se puede descargar el QR para imprimir.
  4. Se puede revocar y regenerar el QR de una mesa.

### HU-2.2 Escaneo QR y apertura de sesión — P0
Como cliente, quiero escanear el QR de mi mesa para abrir el menú y una sesión de consumo.
- Criterios de aceptación:
  1. El QR contiene un token, no IDs secuenciales ni `restaurant_id` expuestos.
  2. Al escanear, el sistema valida el token y devuelve el menú de esa mesa.
  3. Si hay sesión abierta en la mesa, se reutiliza; si no, se crea una nueva.
  4. Se emite un device-token de corta vida vinculado a `(restaurant_id, table_id, session_id, device_fingerprint)`.
  5. Un cliente de la mesa A no puede consultar la cuenta de la mesa B.

### HU-2.3 Consulta del menú desde el móvil — P0
Como cliente, quiero ver categorías, productos, fotos, precios y disponibilidad desde mi teléfono.
- Criterios de aceptación:
  1. Se listan productos disponibles de la mesa/restaurante.
  2. Se muestra foto, nombre, descripción y precio.
  3. Se puede buscar productos.

### HU-2.4 Gestión de estado de mesa y sesión — P0
Como mesero, quiero ver el estado de las mesas y sus sesiones (abierta, cerrada, ocupada, liberada).
- Criterios de aceptación:
  1. Se lista mesas con su sesión actual y estado.
  2. Cerrar una cuenta cierra la sesión y libera la mesa.

### HU-2.5 Múltiples participantes por sesión (D13) — P0
Como cliente en una mesa, quiero escanear el QR de mi mesa y asociarme como participante de la sesión activa para consultar el menú y enviar pedidos junto con otros comensales.
- Criterios de aceptación:
  1. Varios clientes pueden escanear el mismo QR de una mesa y asociarse como `session_participants` de la misma `table_session` activa.
  2. Cada participante recibe su propio device-token de corta vida vinculado a `(restaurant_id, table_id, session_id, device_fingerprint)`.
  3. Todos los pedidos de los participantes se asocian a la misma sesión de mesa.
  4. Un cliente de la mesa A no puede consultar la cuenta ni los pedidos de otro participante de una mesa diferente.
  5. La mesa permite una sola sesión activa, pero múltiples dispositivos/participantes asociados a ella.

---

## Epic 3: Pedidos y cocina

### HU-3.1 Creación de pedido desde el cliente — P0
Como cliente, quiero agregar productos al carrito, añadir observaciones y enviar el pedido.
- Criterios de aceptación:
  1. Se crea una `order` vinculada a la sesión abierta con estado `pending`.
  2. Cada `order_item` guarda snapshot de nombre, precio, impuestos y cantidad.
  3. El cliente recibe un folio y confirma el envío.
  4. El pedido queda pendiente de aprobación del mesero; no aparece en cocina hasta ser aceptado.
  5. Se registra quién aprobó el pedido (`approved_by`, `approved_at`) al pasar a `accepted`.

### HU-3.2 Recepción y preparación en cocina — P0
Como cocinero, quiero ver la cola de preparación y cambiar estados de los platos.
- Criterios de aceptación:
  1. Se lista pedidos por estado (`pending`, `accepted`, `in_preparing`, `ready`, `delivered`, `cancelled`).
  2. Se ven productos, cantidades y notas.
  3. Se puede cambiar a `in_preparing` y `ready`.
  4. Se filtra por estado y antigüedad.

### HU-3.3 Gestión de pedidos por el mesero — P0
Como mesero, quiero aceptar pedidos, autorizar cancelaciones y marcar entregas.
- Criterios de aceptación:
  1. Se acepta un pedido (`pending` → `accepted`) registrando quién lo aprobó.
  2. Se marca como entregado (`ready` → `delivered`).
  3. Se puede solicitar cancelación de un producto o pedido con auditoría: quién solicita, quién autoriza y motivo.
  4. No se eliminan pedidos ni movimientos históricos; se marca como `cancelled`.

### HU-3.4 Pedidos adicionales en la misma sesión — P0
Como cliente en una mesa con sesión abierta, quiero pedir más productos sin abrir una nueva sesión.
- Criterios de aceptación:
  1. Los pedidos adicionales se vinculan a la misma `table_session`.
  2. Se suman al consumo acumulado de la sesión y a la cuenta abierta.
  3. Una sesión cerrada no acepta pedidos nuevos.

### HU-3.5 Notificaciones en tiempo real (SSE) — P0
Como mesero y cocinero, quiero recibir actualizaciones en tiempo real de nuevos pedidos y cambios de estado sin tener que refrescar la pantalla.
- Criterios de aceptación:
  1. El servidor envía notificaciones SSE al panel de cocina y mesero cuando se crea un pedido (`pending`) o cambia su estado.
  2. El cliente recibe notificaciones SSE de cambio de estado de su pedido y de su cuenta.
  3. Eventos: nuevo pedido, cambio de estado de pedido, solicitud de cuenta, cambio de estado de cuenta, cambio de estado de mesa/sesión, producto disponible/no disponible.
  4. Si se pierde la conexión SSE, el cliente recupera el estado mediante consulta normal al API al reconectar.

---

## Epic 4: Cuentas y pagos presenciales

### HU-4.1 Solicitud de cuenta — P0
Como cliente o mesero, quiero solicitar la cuenta de la sesión activa.
- Criterios de aceptación:
  1. Se genera o recupera la `bill` vinculada a la sesión.
  2. Se calculan subtotal, descuentos, impuestos y total desde las órdenes de la sesión.

### HU-4.2 Registro de pagos y pagos parciales — P0
Como mesero, quiero registrar uno o varios pagos para liquidar una cuenta, incluyendo pagos parciales y propinas opcionales.
- Criterios de aceptación:
  1. Una cuenta recibe varios pagos (efectivo, tarjeta terminal, transferencia, otros).
  2. Cada pago registra `idempotency_key` para evitar doble cobro.
  3. Se permite registrar propina opcional (importe fijo o porcentaje), separada del consumo, asociada al pago.
  4. La cuenta pasa a `partially_paid` mientras quede saldo pendiente y a `paid` cuando se cubre el total.
  5. No se almacenan datos completos de tarjetas ni CVV.

### HU-4.3 Cierre de cuenta y liberación de mesa — P0
Como mesero, quiero cerrar la cuenta y liberar la mesa una vez pagada.
- Criterios de aceptación:
  1. El cierre solo permite cuando `amount_paid >= total_amount`.
  2. Al cerrar, se cierra la `table_session` asociada.
  3. La mesa queda disponible para una nueva sesión.
  4. El cierre queda registrado en auditoría.

### HU-4.5 División de cuenta entre participantes (D12, MVP) — P0
Como cliente o mesero en una mesa con varios participantes, quiero pagar por separado los productos que cada persona consumió.
- Criterios de aceptación:
  1. Se pueden asignar productos o cantidades específicas de un `order_item` a diferentes participantes (`order_item_participant_split`).
  2. Cada participante puede pagar por importe personalizado por los productos asignados a él.
  3. La suma de cantidades asignadas por `order_item` no excede la cantidad total del `order_item`.
  4. Se controlan pagos parciales y saldo pendiente por cuenta y por participante.
  5. Cada pago registra `idempotency_key` para evitar doble cobro.
  6. La cuenta no puede cerrarse mientras exista saldo pendiente.
  7. Queda trazabilidad completa en `audit_logs` de asignaciones, pagos por participante y ajustes de división.

### HU-4.4 Anulaciones, devoluciones y reembolsos — P1
Como administrador de restaurante, quiero anular artículos y registrar devoluciones con auditoría.
- Criterios de aceptación:
  1. Las anulaciones y reembolsos quedan en `audit_logs` y `refunds` vinculados al pago.
  2. No se borra el historial financiero.

---

## Epic 5: Catálogo, precios y disponibilidad

### HU-5.1 Gestión de categorías y productos — P0
Como administrador de restaurante, quiero crear, editar y desactivar productos y categorías.
- Criterios de aceptación:
  1. CRUD de categorías y productos con nombre, descripción, precio, imagen y disponibilidad.
  2. Los cambios de precio no afectan pedidos ni cuentas históricas (snapshot).

### HU-5.2 Configuración del restaurante — P0
Como administrador de restaurante, quiero configurar moneda, zona horaria e impuestos.
- Criterios de aceptación:
  1. Se guarda moneda (default MXN) y zona horaria (default America/Mexico_City).
  2. Se configura si los precios incluyen impuesto (default: incluidos) y la tasa por defecto.
  3. Los cambios de configuración de impuestos no modifican pedidos ni cuentas históricas.

---

## Epic 6: Reportes y financieros

### HU-6.1 Reportes de ventas y operación — P0
Como administrador de restaurante, quiero ver ventas, cobros, descuentos, impuestos y utilidad estimada por rango de fechas.
- Criterios de aceptación:
  1. Se distinguen ventas registradas, cobros, descuentos, impuestos, devoluciones y costos.
  2. La utilidad estimada se calcula solo si hay datos de costo suficientes.
  3. No se muestra "ganancia" como ventas brutas.
  4. Los datos se filtran por `restaurant_id` (RLS).

### HU-6.2 Métricas globales de plataforma — P1
Como administrador de plataforma, quiero ver métricas globales agregadas y auditadas.
- Criterios de aceptación:
  1. Métricas agregadas sin acceso indiscriminado a datos sensibles de cada restaurante.

---

## Epic 7: Planes y suscripciones (preparación comercial, sin pasarela de pago)

### HU-7.1 Catálogo de planes y límites — P1
Como administrador de plataforma, quiero definir planes de suscripción con límites y funcionalidades.
- Criterios de aceptación:
  1. Se crean planes con `price_monthly_cents`, `currency`, `trial_days`, `max_tables`, `max_workers`, `max_products` y `features` (JSONB).
  2. Los límites se aplican al crear mesas, trabajadores y productos.

### HU-7.2 Suscripción y estado del restaurante — P1
Como administrador de plataforma, quiero asignar un plan a un restaurante y gestionar el estado de la suscripción.
- Criterios de aceptación:
  1. Estados: `trial`, `active`, `past_due`, `grace`, `suspended`, `cancelled`, `expired`.
  2. Restaurante suspendido: no crea nuevas sesiones ni pedidos; datos conservados.
  3. No hay cobro recurrente automático en el MVP (pasarela de pago fuera de alcance).

---

## Epic 8: Seguridad y auditoría (transversal)

### HU-8.1 Registros de auditoría — P0
Como administrador, quiero trazar cambios críticos: pagos, cierres de cuenta, anulaciones, cambios de estado y revocación de QR.
- Criterios de aceptación:
  1. `audit_logs` registra acción, usuario, entidad, valores antes y después, y timestamp.
  2. Los registros son inmutables (no se editan ni borran).

### HU-8.2 Pruebas de seguridad y aislamiento — P0
Como equipo de calidad, quiero pruebas automatizadas que demuestren ausencia de acceso entre restaurantes.
- Criterios de aceptación:
  1. Pruebas de lectura y escritura cruzada fallan (ver Epic 1, HU-1.4).
  2. Pruebas de revocación de QR: token revocado rechaza accesos.
  3. Pruebas de idempotencia de pagos: mismo `idempotency_key` no se procesa dos veces.

---

## Epic 9: Fuera de alcance del MVP (versiones futuras)

- Pago en línea / pasarela de suscripción.
- Facturación electrónica CFDI (requisitos pendientes de validación).
- Inventario avanzado, delivery, reservas, impresoras térmicas.
- Facturación de costos completa para utilidad real.

---

## Secuencia orientativa de sprints (sin fechas)

| Sprint | Énfasis | Historias principales |
|---|---|---|
| 1 | Fundación y tenant | HU-1.1, HU-1.2, HU-1.3, HU-1.4 |
| 2 | QR y mesas | HU-2.1, HU-2.2, HU-2.3 |
| 3 | Sesiones y estado de mesa | HU-2.4, HU-2.5 (múltiples participantes), flujo de apertura/cierre de sesión |
| 4 | Pedidos y cocina | HU-3.1, HU-3.2, HU-3.3, HU-3.5 (notificaciones SSE) |
| 5 | Pedidos adicionales | HU-3.4 |
| 6 | Cuentas y pagos | HU-4.1, HU-4.2, HU-4.3, HU-4.5 (división de cuenta MVP) |
| 7 | Catálogo y configuración | HU-5.1, HU-5.2 |
| 8 | Reportes y auditoría | HU-6.1, HU-8.1, HU-8.2 |
| 9 | Planes y suscripciones (registro) | HU-7.1, HU-7.2 |
| 10 | Piloto y ajuste | Pruebas en restaurante real, correcciones |

**Dependencias clave:** HU-1.4 (aislamiento) debe completarse antes de exponer cualquier dato de restaurante; HU-2.2 depende de HU-2.1; HU-2.5 depende de HU-2.2; HU-4.3 depende de HU-4.2; HU-4.5 depende de HU-4.2 y HU-2.5; HU-3.5 es transversal a los flujos de pedidos y cuentas.
