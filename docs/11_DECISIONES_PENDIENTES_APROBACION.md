# Estado de decisiones — Sprint 1 autorizado

Lista de decisiones tras la segunda iteración de arquitectura. Las decisiones **D1–D13 han sido aprobadas formalmente** por el propietario del proyecto y quedan marcadas como aprobadas. Las decisiones **D14–D18 continúan pendientes**.

---

## Decisiones aprobadas (D1–D7)

| # | Decisión | Valor aprobado |
|---|---|---|
| D1 | **Lenguaje y framework del backend** | Node.js y TypeScript. Arquitectura de monolito modular. PostgreSQL como base de datos principal. Aislamiento multi-tenant mediante RLS. |
| D2 | **Registro y alta de restaurantes** | Self-registration del propietario permitido (correo del negocio opcional) + alta manual desde panel SaaS. Las cuentas auto-registradas quedan en estado `pending` hasta que el administrador de plataforma (`platform_admin`) las dé de alta (`active`), pudiendo también pausarlas (`suspended`) por falta de pago. |
| D3 | **Impuestos** | Precios con impuestos incluidos por defecto. Cada restaurante configura su tratamiento de impuestos. Snapshots de precios, tasas e importes en operaciones históricas. Los cambios no modifican pedidos anteriores. |
| D4 | **Métodos de pago** | Efectivo, tarjeta mediante terminal física, transferencia bancaria, otros medios. Múltiples registros parciales por cuenta. No almacenar números completos de tarjetas, CVV ni información sensible. Sin pasarela de pago en el MVP. |
| D5 | **Propinas** | Opcionales. Importes fijos o porcentajes. Almacenadas separadas del consumo. Asociadas al pago correspondiente. Identificar al empleado receptor cuando corresponda. Sin reparto automático en el MVP. |
| D6 | **Cancelaciones de pedidos** | El cliente puede solicitar cancelación; la autorización corresponde al mesero. Registrar quién solicita, quién autoriza y el motivo. No eliminar pedidos ni movimientos históricos. Respetar reglas de cancelación según estado del pedido. |
| D7 | **Aprobación de pedidos** | Los pedidos por QR requieren aprobación del mesero antes de enviarse a cocina. Transición `pending → accepted`. Después de la aceptación, continuar con preparación, disponibilidad y entrega. Registrar quién aprobó el pedido. |

---

## Decisiones aprobadas (D8–D13)

| # | Decisión | Valor aprobado |
|---|---|---|
| D8 | **Mecanismo de tiempo real** | SSE (Server-Sent Events) es el mecanismo recomendado para notificaciones del servidor hacia clientes, cocina y panel administrativo. WebSockets solo se evaluará si existe una necesidad bidireccional que SSE no cubra. Eventos en tiempo real: nuevo pedido / cambio de estado de pedido, solicitud de cuenta y cambio de estado de cuenta, cambio de estado de mesa/sesión, producto disponible/no disponible. Si se pierde la conexión, el cliente recupera el estado mediante consulta normal al API. |
| D9 | **Proveedor de hosting y base de datos** | Hostinger es el proveedor preferido para desplegar el SaaS. La modalidad recomendada es Hostinger VPS, dado que se requieren Node.js + TypeScript, PostgreSQL, RLS y procesos persistentes. El backend será Node.js + TypeScript y PostgreSQL seguirá siendo la base de datos principal. El sistema debe permitir actualizaciones en tiempo real mediante SSE, si la implementación y configuración del servidor lo permiten. Se considera Docker para organizar los servicios y facilitar despliegues. Se deben documentar respaldos, seguridad, SSL, variables de entorno, monitoreo y recuperación ante fallos. No se asume un plan específico de Hostinger contratado. La selección del tamaño y recursos del VPS queda pendiente hasta estimar carga, usuarios concurrentes y presupuesto. |
| D10 | **FORCE RLS en tablas críticas** | Aprobado. Activar `FORCE ROW LEVEL SECURITY` en las tablas multi-tenant correspondientes. Mantener roles restringidos y evitar que el rol de aplicación pueda eludir RLS. |
| D11 | **Alcance del reporte de utilidad estimada** | Mostrar utilidad estimada solo cuando existan costos registrados suficientes y confiables. Diferenciar claramente ventas, costos y utilidad estimada. No presentar estimaciones como resultados contables definitivos. Cuando faltan costos, se indica que no hay datos suficientes para calcular utilidad estimada (no se inventa). |
| D12 | **División de cuenta en MVP** | Aprobada como funcionalidad del MVP. Los clientes pueden pagar por separado. Permitir seleccionar productos o cantidades que cada persona pagará. Controlar pagos parciales y saldo pendente. Evitar cobrar dos veces un mismo concepto (idempotencia). Mantener trazabilidad de productos asignados, pagos y ajustes. Considerar pagos por importe personalizado, siempre que no provoquen inconsistencias. |
| D13 | **Sesiones simultáneas por mesa** | Una mesa puede tener una sola sesión activa, pero varios clientes y dispositivos asociados a ella (múltiples amigos escanean el mismo QR y consultan el menú y envían pedidos). Todos los pedidos se asocian a la misma sesión de mesa. Cada cliente puede participar en el pago de la cuenta, incluida la división de productos. La sesión no se cierra mientras exista saldo pendiente. Cuando la cuenta está completamente pagada y el personal confirma el cierre, se finaliza la sesión y se libera la mesa. Los siguientes clientes pueden escanear el mismo QR y comenzar una sesión nueva. No se eliminan pedidos, pagos ni sesiones anteriores. Al cerrar, se revocan/invalidan los tokens de acceso de la sesión anterior, sin invalidar el QR permanente de la mesa. |

---

## Decisiones diferibles (versiones futuras, marcar como propuestas)

| # | Decisión | Estado | Por qué diferir |
|---|---|---|---|
| D14 | Pago en línea / pasarela de suscripción | Pendiente | Fuera de alcance del MVP (regla de 00_PROMPT_INICIAL.md). |
| D15 | Facturación electrónica CFDI | Pendiente | Requisitos pendientes de validación (CSD, PAC, SAT, versión 4.0, uso CFDI); no es asesoría legal. |
| D16 | División de cuenta en la interfaz | Ahora en MVP (D12) | Migrado a decisiones aprobadas; la UI de división se desarrolla dentro del MVP. |
| D17 | Inventario avanzado | Pendiente | No requerido para el piloto de salón. |
| D18 | Delivery y reservas | Pendiente | Fuera de alcance del MVP. |

---

## Preguntas agrupadas (requieren respuesta concreta)

**Modelo comercial:**
1. ¿Qué precios y periodos de prueba tendrá cada plan? ¿Habrá plan gratuito?
2. ¿El cobro de suscripciones será mensual, anual o ambos?

**Registro y onboarding:**
3. ¿El propietario registrará su restaurante directamente (self-registration) o solo mediante alta manual del panel SaaS? ¿Ambas?
4. ¿Se requiere verificación de email antes de activar el restaurante?

**Operación en salón:**
5. ¿Se aceptarán propinas y cómo se registrarán? → **Respondido (D5):** sí, opcionales, importes fijos o porcentajes, separadas del consumo.
6. ¿Los impuestos se muestran incluidos en el precio o desglosados? → **Respondido (D3):** incluidos por defecto, configurables por restaurante.
7. ¿El cliente puede cancelar un pedido o solo solicitarlo al mesero? → **Respondido (D6):** el cliente solicita, el mesero autoriza.
8. ¿Requieren impresión de comandas en cocina desde el inicio? → Pendiente de definir (no aprobado aún).

**Financiero:**
9. ¿Qué métodos de pago se registrarán en el MVP (efectivo, tarjeta, transferencia, vales)? → **Respondido (D4):** efectivo, tarjeta terminal, transferencia, otros.
10. ¿Cada restaurante define su propia moneda y zona horaria, o se estandariza MXN / America/Mexico_City? → **Respondido:** cada restaurante define su moneda y zona horaria (defaults MXN / America/Mexico_City).

**Legal (México):**
11. ¿Se requiere validación legal externa antes de publicar el aviso de privacidad y el flujo de consentimiento (LFPDPPP)?

---

## Supuestos claramente etiquetados (no requieren aprobación, solo constan)

- S1: Se usará PostgreSQL como base de datos principal con RLS.
- S2: El modelo comercial (planes y suscripciones) se registra en el MVP, pero el cobro recurrente real se integra en versión posterior.
- S3: Los pagos del MVP son presenciales (efectivo/tarjeta en terminal); no hay pasarela de pago en línea.
- S4: El cliente no requiere registro obligatorio; accede mediante QR y device-token.
- S5: Una mesa tiene una sola sesión activa en el MVP, pero múltiples clientes y dispositivos pueden asociarse a esa sesión (D13).

---

## Siguiente paso sugerido

Las decisiones D1–D13 están aprobadas. El Sprint 1 (fundación y multi-tenant) está autorizado para iniciar según `docs/10_BACKLOG_ACTUALIZADO.md`. Las decisiones D14–D18 continúan pendientes y no deben marcarse como aprobadas sin autorización expresa. La selección del tamaño y recursos del VPS de Hostinger (D9) queda pendiente de estimación de carga, usuarios concurrentes y presupuesto.
