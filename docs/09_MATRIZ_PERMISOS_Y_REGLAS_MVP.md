# Matriz de permisos actualizada y reglas de negocio definitivas (MVP)

Este documento consolida la matriz de permisos por rol y las reglas de negocio definitivas para el MVP.

---

## 1. Roles del sistema

| Rol | Ámbito | Descripción |
|---|---|---|
| `platform_admin` | Plataforma | Administra restaurantes, estados de cuenta, planes; métricas globales agregadas y auditadas. No accede rutinariamente a datos operativos de un restaurante concreto. |
| `restaurant_owner` | Restaurante | Dueño del negocio. Acceso total al propio restaurante: configuración, catálogo, mesas, trabajadores, reportes, cuentas y pagos. |
| `restaurant_admin` | Restaurante | Administrador operativo del restaurante. Casi todo el acceso del dueño, salvo configuración de plataforma y suscripción (según plan). |
| `waiter` / `mesero` | Restaurante | Vista exclusiva `/mesero`: toma pedidos, aprueba pedidos QR, atiende mesas, registra pagos, gestiona cuentas, consulta estado de mesas. No accede a `/cocina` ni `/admin`. |
| `kitchen` / `cocina` | Restaurante | Vista exclusiva `/cocina`: ve cola de preparación aprobada, cambia estados de platos (`in_preparing`, `ready`). No accede a `/mesero` ni `/admin`. |
| `customer` / `cliente` | Sesión de mesa | Sin registro obligatorio. Accede solo a su propia sesión mediante device-token vinculado al QR escaneado. |

Un trabajador puede tener **una sola membresía activa por restaurante** en el MVP; puede pertenecer a varios restaurantes mediante membresías separadas, pero cada consulta/operación se acota al restaurante del contexto autenticado. No se concede acceso solo por conocer un `restaurant_id`.

---

## 2. Matriz de permisos por módulo (MVP)

| Módulo / acción | Platform Admin | Restaurant Owner | Restaurant Admin | Waiter | Kitchen | Cliente |
|---|---|---|---|---|---|---|
| Gestionar restaurantes (alta/baja/estado) | Sí | Solo el propio | No | No | No | No |
| Ver métricas globales agregadas | Sí | No | No | No | No | No |
| Configurar perfil del restaurante (nombre, logo, moneda, zona horaria) | Soporte auditado | Sí | Sí | No | No | No |
| Menú y categorías (CRUD productos) | Soporte limitado/auditado | Sí | Sí | Lectura | Lectura | Lectura de su mesa |
| Subir imágenes | Soporte limitado | Sí | Sí | No | No | No |
| Mesas y QR (CRUD, imprimir, revocar/regenerar) | Soporte limitado/auditado | Sí | Sí | Lectura operativa | Lectura operativa | Solo su mesa (vía QR) |
| Crear y editar pedidos | Métricas/soporte controlado | Sí | Sí | Sí (tomar pedido) | No | Solo su sesión |
| Asociarse como participante de sesión | No | No | No | Según permiso | No | Sí (propio device-token) |
| Cambiar estado de pedido (cocina) | No | Sí | Sí | Según permiso | Sí (preparar/listo) | Ver estado de sus pedidos |
| Ver cuentas y solicitudes de cuenta | Sin acceso rutinario | Sí | Sí | Según permiso | No | Consulta de su sesión |
| Registrar pagos y método de pago | No | Sí | Sí | Según permiso | No | No (solo solicitar) |
| Cerrar cuenta y liberar mesa | No | Sí | Sí | Según permiso | No | No |
| Anulaciones, devoluciones y reembolsos | No | Sí | Sí | Según permiso (con auditoría) | No | No |
| Trabajadores y membresías (invitar, editar rol) | No | Sí | Según permiso | No | No | No |
| Reportes del restaurante | Métricas globales | Sí | Sí | Según permiso | No | No |
| Planes y suscripciones | Sí | Ver el propio | Ver el propio | No | No | No |
| Auditoría | Sí | Sí (propio) | Sí (propio) | Según permiso | No | No |

**Notas:**
- "Según permiso" indica que el restaurante puede configurar qué acciones permite a ese rol dentro del módulo (RBAC sencillo por módulo, no permisos granulares por campo en el MVP).
- Todo trabajador requiere membresía explícita (`restaurant_memberships`) a un restaurante.
- El cliente nunca accede a datos de otra mesa; su acceso está acotado por el device-token de su sesión y RLS por restaurante.

---

## 3. Reglas de negocio definitivas para el MVP

### 3.1 Mesas, sesiones y pedidos

1. **Una mesa tiene como máximo una sesión abierta** en el MVP. Una sesión cerrada no acepta pedidos nuevos; la siguiente visita inicia una nueva sesión.
2. **Múltiples participantes por sesión (D13):** varios clientes y dispositivos pueden asociarse a la misma sesión activa de una mesa. Cada cliente escanea el QR y crea su propio `session_participant` vinculado a la `table_session` común. Todos sus pedidos se asocian a esa única sesión.
3. **Cada pedido pertenece a una sesión de mesa activa.** No existen pedidos huérfanos sin sesión.
4. **Una sesión acumula varios pedidos.** Todos los pedidos de una visita se relacionan con la misma sesión.
5. **El cierre de cuenta cierra la sesión y libera la mesa.** Una vez cerrada la sesión, no se pueden agregar pedidos nuevos a ella.
6. **La sesión no se cierra mientras exista saldo pendiente** en la cuenta asociada. Solo cuando la cuenta está completamente pagada y el personal confirma el cierre, se finaliza la sesión y se liberan los device-tokens de los participantes.
7. **Folio por pedido:** cada pedido recibe un folio legible para el cliente y la cocina.
8. **Aprobación de pedidos por QR:** todo pedido creado mediante QR requiere aprobación del mesero antes de enviarse a cocina. Transición `pending → accepted`. Se registra quién aprobó (`approved_by`, `approved_at`).
9. **Cancelaciones:** el cliente puede solicitar la cancelación; la autorización corresponde al mesero. Se registra quién solicita, quién autoriza (`cancelled_by`, `cancelled_at`) y el motivo (`cancellation_reason`). No se eliminan pedidos ni movimientos históricos.
10. **Revocación de tokens al cierre:** al cerrar una sesión, se invalidan los device-tokens de todos los participantes de esa sesión. El QR permanente de la mesa no se invalida; los siguientes clientes pueden escanearlo para iniciar una sesión nueva.
11. **No se eliminan pedidos, pagos ni sesiones anteriores** al cerrar una sesión; el historial se conserva.

### 3.2 Catálogo y snapshots

8. **Snapshot obligatorio:** en `order_items` y `bill_items` se guarda nombre, descripción, precio unitario, tasa de impuesto, monto de impuesto y descuento al momento de la venta.
9. **Impuestos incluidos por defecto:** los precios muestran impuestos incluidos. Cada restaurante configura su tratamiento de impuestos (`restaurant_settings.tax_included_in_prices`, `default_tax_rate`).
10. **Cambios de precio o disponibilidad no modifican pedidos ni cuentas históricas.** Solo afectan a pedidos nuevos.
11. **Producto no disponible:** no puede agregarse a un carrito nuevo. Si se agota durante la preparación, se anula el artículo o el pedido con auditoría.
12. **Eliminar un producto lo archiva del catálogo.** Deja de aparecer a clientes y personal, pero se conservan sus snapshots históricos de pedidos, cuentas y costos.

### 3.3 Cuentas y pagos

12. **Una cuenta pertenece a una sesión.** Una cuenta recibe varios pagos (efectivo, tarjeta, transferencia, otros), incluyendo pagos parciales.
13. **División de cuenta entre participantes (D12, MVP):** varios clientes de la misma sesión pueden pagar por separado. Se permite seleccionar productos o cantidades específicas que cada persona pagará, registrados en `order_item_participant_split`. Cada participante puede usar un importe personalizado, siempre que la suma de pagos no exceda el total de la cuenta y no genere inconsistencias.
14. **Control de pagos parciales y saldo pendiente:** la cuenta rastrea cuánto ha pagado cada participante y cuánto queda pendiente. La sesión no se cierra mientras exista saldo pendiente.
15. **Propinas opcionales:** se aceptan importes fijos o porcentajes, almacenadas separadas del consumo y asociadas al pago correspondiente (`payments.tip_amount`, `tip_percentage`). No hay reparto automático en el MVP.
16. **Estado de cuenta:** `open`, `partially_paid`, `paid`, `voided`. Mientras haya `amount_pending > 0`, la cuenta está abierta.
17. **Idempotencia de pagos:** cada pago registra `idempotency_key` para evitar doble cobro. Un mismo `idempotency_key` rechazado si ya fue procesado.
18. **Cierre de cuenta:** solo cuando `amount_paid >= total_amount`. Al cerrar, se cierra la sesión asociada y se revocan los device-tokens de los participantes.
19. **No se almacenan números completos de tarjetas ni CVV.**
20. **Anulaciones, devoluciones y reembolsos se auditan** (`audit_logs`, `refunds` vinculados a `payments`); no se borra historial financiero. Las asignaciones de productos a participantes en divisiones de cuenta también quedan trazadas en auditoría.

### 3.4 Financiero (definiciones MVP)

25. **Ventas registradas:** importe de pedidos confirmados/entregados según política del restaurante.
26. **Cobros:** dinero efectivamente recibido (suma de pagos `completed`).
27. **Descuentos:** monto descontado aplicado en pedidos y cuentas.
28. **Impuestos:** monto de impuestos recaudados (snapshot por artículo; IVA en México por defecto, configurable).
29. **Devoluciones:** dinero devuelto mediante `refunds` vinculado a un pago.
30. **Costos:** costo de producto capturado en `product_cost_history` y snapshot `cost_snapshot` en `order_items`.
31. **Utilidad estimada (D11):** cobros − devoluciones − costos, **solo cuando existan costos registrados suficientes y confiables**. Cuando faltan costos, se indica que no hay datos suficientes para calcularla; no se presenta una estimación inventada.
32. **Diferenciación clara:** ventas, cobros, descuentos, impuestos, devoluciones, costos y utilidad estimada se muestran como conceptos separados.
33. **No presentar estimaciones como resultados contables definitivos:** la utilidad estimada es una aproximación operativa, no una ganancia contable real.
34. **No llamar "ganancia" a ventas brutas.**

### 3.5 Suscripciones y estado del restaurante (preparación comercial)

27. **Cada restaurante tiene una suscripción** vinculada a un plan (`subscription_plans` → `subscriptions`).
28. **Estados de suscripción:** `trial`, `active`, `past_due`, `grace`, `suspended`, `cancelled`, `expired`.
29. **Restaurante suspendido:** no puede crear nuevas sesiones ni pedidos; operación de lectura restringida. Los datos se conservan.
30. **Límites configurables por plan:** `max_tables`, `max_workers`, `max_products` y funcionalidades (`features` en JSONB). Se aplican en la capa de aplicación al crear mesas, trabajadores o productos.
31. **No hay pasarela de pago en el MVP.** Los pagos se registran como presenciales (efectivo/tarjeta en terminal); la suscripción en el MVP es un registro preparatorio, sin cobro recurrente automático.

### 3.6 Seguridad y multi-tenant

35. **Contexto de tenant por transacción:** `SET LOCAL app.current_restaurant_id` sobre cada conexión del pool; nunca se confía en `restaurant_id` enviado por el navegador.
36. **RLS en todas las tablas de tenant:** políticas `USING (restaurant_id = current_setting(...))`.
37. **FORCE RLS activado (D10):** en tablas multi-tenant críticas para reforzar el aislamiento incluso cuando el propietario de la tabla sea el rol de aplicación. El rol de aplicación no puede eludir RLS.
38. **QR seguro:** token aleatorio de alta entropía, no expone IDs secuenciales; revocable y regenerable.
39. **Vinculación dispositivo-sesión:** device-session JWT de corta vida acotado a `(restaurant_id, table_id, session_id, device_fingerprint)`.
40. **Tiempo real (D8):** SSE para notificaciones servidor→cliente, cocina y panel administrativo. Eventos: nuevo pedido/cambio de estado, solicitud de cuenta, cambio de estado de mesa/sesión, producto disponible/no disponible. WebSockets solo si hay necesidad bidireccional que SSE no cubre.
41. **Auditoría:** registros inmutables para pagos, cierres de cuenta, anulaciones, cambios de estado de pedidos, revocación de QR y asignaciones de división de cuenta.

### 3.7 Registro de restaurantes

37. **Self-registration permitido:** el propietario puede registrar su restaurante directamente (nombre, email, dirección, moneda, zona horaria). Se crea restaurante en `trial/pending`, primera suscripción en prueba y el primer usuario con rol `restaurant_owner`.
38. **Verificación de email requerida** antes de activar operaciones.
39. **Alta manual desde el panel SaaS:** el `platform_admin` puede crear restaurante y primer administrador (para cuentas enterprise o onboarding asistido).
40. **Asistente de configuración inicial:** categorías, productos, mesas y generación de QR para imprimir.

### 3.8 México (protección de datos y facturación)

41. **LFPDPPP:** aviso de privacidad, consentimiento para tratamiento de datos, derechos ARCO (acceso, rectificación, cancelación, oposición), minimización de datos, medidas de seguridad y aviso de breach a la autoridad cuando corresponda.
42. **CFDI/facturación electrónica:** módulo futuro. Requisitos pendientes de validación (CSD, PAC, SAT, versión 4.0, uso de CFDI, complementos). No es parte del MVP y no se asume asesoría fiscal.
