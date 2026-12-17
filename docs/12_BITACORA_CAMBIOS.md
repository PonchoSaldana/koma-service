# Bitácora de Cambios — SaaS de Restaurantes

**Fecha:** 15 de diciembre de 2026  
**Propósito:** Registrar todos los cambios realizados para permitir continuidad al reabrir OpenCode.

## Administración editable del catálogo (16 de diciembre de 2026)

- El panel `/admin` permite editar nombre, descripción, precio, tasa de impuesto, categoría e imagen de un platillo.
- Agregada eliminación mediante archivado (`products.is_active`), para retirarlo del menú sin perder snapshots históricos de pedidos y costos. La disponibilidad (`is_available`) sigue siendo independiente.
- Nueva migración `011_product_archiving.sql`; la operación está limitada al tenant autenticado y a `restaurant_owner` / `restaurant_admin`.

---

## Cambios en documentos de planeación (`docs/`)

### docs/11_DECISIONES_PENDIENTES_APROBACION.md
- **Antes:** Todas las decisiones D1–D7 estaban listadas como pendientes de aprobación.
- **Después:** D1–D7 marcadas como **aprobadas** con sus valores definitivos; sección de decisiones importantes (D8–D13) y diferibles (D14–D18) mantenidas como pendientes; sección de siguiente paso actualizada.

### docs/06_ARQUITECTURA_REVISADA.md
- Tabla de stack: Backend definido como "Node.js (TypeScript)" (eliminada la opción Python/FastAPI).
- Sección 8: Dividida en "Decisiones aprobadas" (D1–D7 con sus valores) y "Decisiones pendientes" (D8–D13).

### docs/07_MODELO_ENTIDAD_RELACION.md
- Entidad `orders`: agregados campos `approved_by`, `approved_at`, `cancelled_by`, `cancelled_at`, `cancellation_reason`.
- Entidad `payments`: agregados campos `tip_amount`, `tip_percentage`, `received_by`.
- Principios del modelo: agregadas notas sobre propinas, aprobación de pedidos y cancelaciones auditadas.

### docs/08_FLUJOS_NEGOCIO.md
- Flujo de pedido (sección 3): paso de "aprobación del mesero" antes de enviar a cocina; estado `pending → accepted`; diagrama actualizado.
- Estados de pedido (sección 4): transición `pending → accepted` por mesero; reglas de cancelación con quién solicita, quién autoriza y motivo; sin borrar historial.
- Flujo de pagos (sección 6): paso opcional de registro de propina (importe fijo o porcentaje) separado del consumo.

### docs/09_MATRIZ_PERMISOS_Y_REGLAS_MVP.md
- Reglas 6 y 7: aprobación de pedidos por QR y cancelaciones con autorización de mesero.
- Regla 9: impuestos incluidos por defecto, configurables por restaurante.
- Regla 13: propinas opcionales separadas del consumo.
- Numeración corregida en secciones 3.4 a 3.8 (se añadieron reglas, se reindexaron).

### docs/10_BACKLOG_ACTUALIZADO.md
- HU-3.1: criterios de aceptación actualizados (pedido `pending`, aprobación del mesero, registro de `approved_by`/`approved_at`).
- HU-3.3: criterios de aceptación actualizados (registro de quién solicita/autoriza/motivo de cancelación; sin borrar historial).
- HU-4.2: criterios de aceptación actualizados (métodos de pago efectivo/tarjeta terminal/transferencia/otros; propina opcional; no guardar datos de tarjeta).
- HU-5.2: criterios de aceptación actualizados (impuestos incluidos por defecto; cambios no afectan histórico).

### docs/00_ESTADO_PROYECTO.md (NUEVO)
- Estado real del proyecto, sprint actual, decisiones aprobadas/pendientes, archivos creados/modificados/pendientes, siguiente tarea concreta.

### docs/12_BITACORA_CAMBIOS.md (NUEVO)
- Este archivo.

---

## Archivos creados (código e infraestructura)

### Raíz del proyecto
| Archivo | Descripción |
|---------|-------------|
| `package.json` | Dependencias y scripts del proyecto |
| `tsconfig.json` | Configuración TypeScript estricto |
| `jest.config.ts` | Configuración de pruebas Jest + ts-jest |
| `.env.example` | Variables de entorno de ejemplo |
| `docker-compose.yml` | PostgreSQL 16 + PgBouncer (modo transacción) |

### Código fuente (`src/`)
| Archivo | Descripción |
|---------|-------------|
| `src/index.ts` | Punto de entrada, health check, verificación de RLS |
| `src/shared/db/connection.ts` | Pool pg, `withTenantContext` (SET LOCAL), `withTransaction`, `assertTenantContext` |
| `src/shared/db/index.ts` | Re-exportador del módulo de base de datos |
| `src/shared/middleware/tenant-middleware.ts` | `runWithRestaurant`, `validateUserRestaurantAccess`, `getRestaurantIdForUser` |
| `src/shared/errors/index.ts` | Clases de error personalizadas |
| `src/modules/platform/users/repository.ts` | CRUD de usuarios (plataforma) |
| `src/modules/restaurant/restaurants/repository.ts` | CRUD de restaurantes con contexto de tenant |

### Carpetas de módulos creadas (vacías, para Sprint 2+)
`src/modules/platform/roles/`, `src/modules/platform/subscriptions/`, `src/modules/restaurant/memberships/`, `src/modules/restaurant/settings/`, `src/modules/tables/tables/`, `src/modules/tables/qr_tokens/`, `src/modules/tables/sessions/`, `src/modules/orders/orders/`, `src/modules/orders/order_items/`, `src/modules/bills/bills/`, `src/modules/bills/payments/`, `src/modules/bills/refunds/`, `src/modules/audit/audit_logs/`

### Migraciones SQL (`migrations/`)
| Archivo | Descripción |
|---------|-------------|
| `001_platform.sql` | Tablas de plataforma: `users`, `roles`, `subscription_plans` |
| `002_tenant_core.sql` | Tablas de tenant con `restaurant_id` + índices |
| `003_rls_policies.sql` | Roles `saas_app`/`saas_migrator`, RLS habilitado, políticas de aislamiento, `app.set_tenant_context()` |

### Pruebas (`tests/`)
| Archivo | Descripción |
|---------|-------------|
| `tests/global-setup.ts` | Conecta a PostgreSQL, ejecuta las 3 migraciones |
| `tests/global-teardown.ts` | Limpieza post-pruebas |
| `tests/isolation/multi-tenant-isolation.test.ts` | Pruebas de aislamiento multi-tenant (RLS, lectura/escritura cruzada, contexto transaccional, usuario sin membresía) |

### Scripts (`scripts/`)
| Archivo | Descripción |
|---------|-------------|
| `scripts/create-migration.js` | Generador de migraciones SQL |

---

## Archivos modificados (documentos de planeación)

| Archivo | Cambio principal |
|---------|-----------------|
| `docs/06_ARQUITECTURA_REVISADA.md` | Backend Node.js/TypeScript definido; decisiones divididas aprobadas/pendientes |
| `docs/07_MODELO_ENTIDAD_RELACION.md` | Campos de aprobación, cancelación y propinas en modelo |
| `docs/08_FLUJOS_NEGOCIO.md` | Flujos actualizados con aprobación de mesero y propinas |
| `docs/09_MATRIZ_PERMISOS_Y_REGLAS_MVP.md` | Reglas de negocio actualizadas (D1–D7) |
| `docs/10_BACKLOG_ACTUALIZADO.md` | Criterios de aceptación de HU actualizados |
| `docs/11_DECISIONES_PENDIENTES_APROBACION.md` | D1–D7 marcadas como aprobadas |

---

## Archivos pendientes (no creados aún)

| Archivo / Carpeta | Motivo |
|-------------------|--------|
| Implementación de módulos: tables, qr_tokens, sessions, orders, order_items, bills, bill_items, payments, refunds, audit_logs | Pendiente para Sprint 2+ |
| Endpoints/controladores de API | Pendiente para Sprint 2+ |
| Middleware de autenticación JWT | Pendiente para Sprint 2+ |
| Pruebas unitarias de módulos individuales | Pendiente para Sprint 2+ |
| `.env` (real, con valores) | No se debe crear con valores reales; solo `.env.example` |

---

## Estado de pruebas

| Prueba | Código escrito | Ejecutada | Resultado |
|--------|---------------|-----------|-----------|
| Compilación TypeScript (`tsc --noEmit`) | Sí | Sí | ✅ Pasó |
| Instalación de dependencias (`npm install`) | Sí | Sí | ✅ Pasó (402 paquetes, Windows) |
| Migraciones contra PostgreSQL 18.1 | Sí | Sí | ✅ Pasó (`001`, `002`, `003` sin errores) |
| Pruebas de aislamiento multi-tenant | Sí | Sí | ✅ Pasó (17/17 en 1.23 s) |

## Cierre del Sprint 1 (correcciones aplicadas — 15 de diciembre de 2026)

1. `src/modules/tables/tables/repository.ts`: corregido import de `runWithRestaurant` hacia `../../../shared/middleware/tenant-middleware`.
2. `src/shared/db/connection.ts`: reemplazado `SET LOCAL app.current_restaurant_id = $1` por `SELECT set_config('app.current_restaurant_id', $1, true)` (compatible con parámetros posicionales en PostgreSQL).
3. `migrations/003_rls_policies.sql`:
   - Creado esquema `app` y permiso `USAGE` para `saas_app`.
   - `saas_app` declarado explícitamente con `NOBYPASSRLS`.
   - `app.set_tenant_context()` actualizado para usar `PERFORM set_config(..., true)`.
   - Activado `FORCE ROW LEVEL SECURITY` en las 15 tablas multi-tenant (decisión D10 aprobada).
   - Políticas RLS corregidas con `NULLIF(current_setting('app.current_restaurant_id', true), '')::UUID` para evitar error de cast cuando una conexión reutilizada regresa cadena vacía `''`.
4. `tests/global-setup.ts`: migraciones ejecutables vía `pg` + `fs.readFileSync` (sin depender de `psql` en `PATH`).
5. `tests/isolation/multi-tenant-isolation.test.ts`: corregido error de sintaxis, orden de inserción de `roles`, creación de `table_sessions` antes de `orders`, separación de `adminPool` (seed/cleanup) y `appPool` (`saas_app`, pruebas RLS reales), y verificación explícita de `rolbypassrls = false` y `relforcerowsecurity = true`.
6. `.gitignore` creado y repositorio sincronizado con `https://github.com/PonchoSaldana/saas-restaurantes` (`main`).

**Siguiente paso:** Pruebas piloto en restaurante real y preparación de despliegue en Hostinger VPS (D9).

## Refinamiento de identidad Koma, Superadmin, empleados y UX (15 de diciembre de 2026)

1. **Identidad visual y Landing (`frontend/`):**
   - Aplicada la **Paleta Oficial de Koma** (`#E85D2A`, `#C94A1C`, `#FFF3EE`, `#FFFFFF`, `#F9F8F6`, `#E5E4E0`, `#52525B`, `#18181B` y estados semánticos `#16A34A`, `#D97706`, `#DC2626`, `#2563EB`).
   - Recortado margen transparente de `frontend/public/brand/koma-sinfondo.png` (`1377×353`) para tamaño protagonista en header, login, registro y panel.
   - Eliminados todos los términos técnicos y menciones a prueba gratuita de `LandingPage.tsx` y `RegisterPage.tsx`; agregado simulador interactivo (`Cliente / Mesero / Cocina`).
2. **PWA selectiva (`App.tsx`, `index.html`):**
   - `PwaManifestController` habilita el manifest PWA para el equipo/administración y lo oculta/bloquea (`beforeinstallprompt`) en rutas de comensales (`/m/*`).
3. **Superadmin (`007_platform_admins.sql`, `008_platform_restaurants_list.sql`, `SaasAdminPage.tsx`):**
   - Tabla `platform_admins` + `app.is_platform_admin()`, `scripts/create-superadmin.js`, listado `GET /api/platform/restaurants` y botones para **Dar de alta**, **Pausar por falta de pago** y **Reactivar cuenta**.
4. **Registro y contraseñas (`PasswordInput.tsx`, `onboarding/`):**
   - `restaurant_email` opcional en registro (usa `owner_email` por defecto).
   - `<PasswordInput>` con botón de ojo y barra + lista de seguridad en vivo (8+ caracteres, mayúscula, minúscula, número, carácter especial).
5. **Empleados y separación de vistas (`009_employee_username.sql`, `memberships/`, `orders/routes.ts`, `LoginPage.tsx`, `AdminPage.tsx`):**
   - Soporte de `users.username` para crear meseros y cocineros solo con usuario y contraseña (sin correo obligatorio); selector de puesto simplificado a **Mesero** y **Cocina**; pestaña **Entrar como empleado** en `/login`.
   - Separación estricta de vistas: `waiter` solo accede a `/mesero` y `kitchen` solo a `/cocina`.
6. **Mesas (`tables/`):**
   - Etiqueta explícita **Número de personas (capacidad)** y endpoint `DELETE /api/admin/tables/:id` (borra si no tiene sesiones, o desactiva si tiene historial previo; bloquea si hay sesión abierta).

## Sprint 10 — Frontend MVP de Koma (15 de diciembre de 2026)

1. `src/modules/auth/routes.ts`: agregado `GET /api/auth/me` para restaurar sesión desde cookie `HttpOnly` sin usar `localStorage`.
2. `frontend/`: proyecto React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + GSAP + Lucide + `qrcode.react` con proxy `/api` → `http://localhost:3000`, `esbuild.drop` en build de producción (`web-security-guard`) y logos de **Koma** en `frontend/public/brand/` + `manifest.webmanifest`.
3. Páginas implementadas:
   - `LandingPage.tsx` (`/`), `RegisterPage.tsx` (`/registro`), `LoginPage.tsx` (`/login`).
   - `ClientMenuPage.tsx` (`/m/:token`, PWA móvil primero con SSE `/api/client/events`, carrito, pedidos y cuenta).
   - `KitchenPage.tsx` (`/cocina`, cola de preparación en tiempo real vía SSE).
   - `WaiterPage.tsx` (`/mesero`, mesas, aprobación de pedidos, entregas, cobros parciales/propinas/cierre).
   - `AdminPage.tsx` (`/admin`, menú y captura de costos D11, mesas y QR descargable SVG/regenerar/revocar, equipo, reportes D11 + `audit_logs` y configuración).
   - `SaasAdminPage.tsx` (`/saas`, métricas globales y planes).
4. Verificación: `frontend` build (`tsc --noEmit && vite build`) ✅, auditoría `web-security-guard` ✅ (0 violaciones), backend `tsc --noEmit` ✅ y `npm test` (**8/8 suites, 54/54 pruebas aprobadas**).

## Identidad de marca y skills de diseño (15 de diciembre de 2026)

1. Nombre oficial de la plataforma definido como **Koma** en `docs/01_VISION_Y_PRODUCTO.md`, `docs/00_ESTADO_PROYECTO.md`, `README.md` y `docs/12_BITACORA_CAMBIOS.md`.
2. Carpeta de logotipos creada en `assets/koma/logos/` con guía en `assets/koma/logos/README.md`.
3. Skills globales instalados en `C:\Users\Alfonso\.gemini\config\skills\`: `frontend-design`, `ui-ux-pro-max`, `motionsites-web-builder`, `web-security-guard` y `antigravity-design-expert` (descargado directamente desde `zansued/antigravity-agent-vault`).

## Endurecimiento de seguridad (`web-security-guard`) y cierre de brechas de auditoría (15 de diciembre de 2026)

1. `src/shared/db/connection.ts`: pool singleton reutilizable (`getSharedPool`, `closeSharedPool`) en lugar de crear/destruir un `Pool` en cada consulta.
2. `src/app.ts`: cabeceras explícitas Helmet (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `HSTS`), bloqueo de `CORS_ORIGIN=*`, sin fuga de stack traces.
3. `src/shared/middleware/rate-limit.ts` y `src/shared/validation/uuid.ts`: rate limiting por IP en `/api/auth/login`, `/api/public/restaurants/register` y `/api/public/qr/:token/scan`; validación UUID (`400` en lugar de `500`).
4. `src/shared/middleware/auth-middleware.ts`, `src/modules/auth/routes.ts` y `src/modules/tables/routes.ts`: cookies `HttpOnly; SameSite=Strict` (`staff_token` y `device_token`), `POST /api/auth/logout`, y bloqueo de login (`403`) si el restaurante está `pending`, `suspended` o `cancelled`.
5. `src/modules/onboarding/repository.ts` y `src/modules/restaurant/memberships/repository.ts`: `bcrypt` con costo mínimo `>= 12`.
6. `src/modules/restaurant/settings/routes.ts` (NUEVO): `GET/PATCH /api/admin/restaurant` y `GET/PATCH /api/admin/settings` (HU-5.2).
7. `src/modules/tables/tables/repository.ts`, `src/modules/catalog/repository.ts` y `src/modules/orders/repository.ts`: límites de plan `max_tables` y `max_products` (HU-7.1), bloqueo de URLs `javascript:`/`data:` en `image_url`/`logo_url`, `POST /api/admin/products/:id/cost` (`product_cost_history`) y copia automática hacia `order_items.cost_snapshot` (D11).
8. `tests/security/security-and-http.test.ts` (NUEVO): 5 pruebas HTTP reales end-to-end.
9. Resultado: `npx tsc --noEmit` (**0 errores**) y `npm test` (**8/8 suites, 54/54 pruebas aprobadas**).

## Sprint 9 — Onboarding SaaS (D2), trabajadores, planes y panel plataforma (15 de diciembre de 2026)

1. `migrations/006_onboarding_and_plans.sql`:
   - Planes iniciales (`starter`, `professional`), tabla `email_verification_tokens` y funciones `SECURITY DEFINER` (`app.onboard_restaurant`, `app.verify_restaurant_email`, `app.platform_set_restaurant_status`, `app.platform_aggregated_metrics`).
2. `src/modules/onboarding/repository.ts` y `routes.ts`: `POST /api/public/restaurants/register` (estado `pending`, suscripción `trial`, token de verificación) y `POST /api/public/auth/verify-email` (`pending → active`, D2).
3. `src/modules/restaurant/memberships/repository.ts` y `routes.ts`: `GET/POST /api/admin/workers`, `PATCH /api/admin/workers/:id` con verificación de `max_workers` del plan y auditoría.
4. `src/modules/platform/subscriptions/repository.ts` y `src/modules/platform/routes.ts`: `/api/platform/plans`, `/api/platform/restaurants` (alta manual D2), `/api/platform/restaurants/:id/status` y `/api/platform/metrics` (métricas agregadas sin exponer datos de tenants).
5. `tests/onboarding/onboarding-and-platform.test.ts` (NUEVO): 5 pruebas de integración.
6. Resultado `npm test`: **7/7 suites, 49/49 pruebas aprobadas** en PostgreSQL 18.1 (6 migraciones aplicadas desde cero). `npx tsc --noEmit`: **0 errores**.

## Sprint 7/8 — Reportes financieros (D11), auditoría y admin de mesas/QR (15 de diciembre de 2026)

1. `src/modules/reports/repository.ts`, `index.ts` y `routes.ts` (NUEVO):
   - `getFinancialReport`: distingue `registered_sales`, `discounts`, `taxes`, `collections`, `tips_collected`, `refunds`, `net_collections` y `cost_analysis`.
   - Cumple estrictamente **D11**: `estimated_profit` es `null` cuando faltan `cost_snapshot` en los artículos vendidos; solo calcula utilidad estimada operativa cuando la cobertura es del 100% (`has_sufficient_cost_data = true`).
   - Endpoint `GET /api/admin/reports/financial` (`restaurant_owner` / `restaurant_admin`).
2. `src/modules/audit/audit_logs/repository.ts` e `index.ts` (NUEVO):
   - `listAuditLogs` acotado por RLS; endpoint `GET /api/admin/audit-logs`.
3. `src/modules/tables/routes.ts`: agregados `/api/staff/tables`, `/api/admin/tables` (crea mesa + primer QR), `PATCH /api/admin/tables/:id`, `GET /api/admin/tables/:id/qr`, `POST /api/admin/tables/:id/qr/regenerate` y `POST /api/admin/qr/:id/revoke`.
4. `tests/reports/reports-and-audit.test.ts` (NUEVO): 3 pruebas verificando desglose financiero, omisión de utilidad sin costos suficientes (D11), cálculo con cobertura 100%, consulta de `audit_logs` y aislamiento RLS.
5. Resultado `npm test`: **6/6 suites, 44/44 pruebas aprobadas** en PostgreSQL 18.1. `npx tsc --noEmit`: **0 errores**.

## Sprint 5/6 — Cuentas, pagos idempotentes, propinas, división y cierre (15 de diciembre de 2026)

1. `src/modules/bills/repository.ts` e `index.ts` (NUEVO):
   - `getOrCreateBillForSession`: cuenta consolidada con snapshots en `bill_items` y sincronización de totales con `table_sessions`.
   - `recordPayment`: pagos parciales (`cash`, `card`, `transfer`, `voucher`, `other`, **D4**), bloqueo `FOR UPDATE` contra doble cobro, idempotencia por `idempotency_key` (`idempotent_replay`), propinas opcionales fijas o % separadas del consumo (**D5**).
   - `assignItemSplit` / `listSplitsBySession`: división de `order_items` entre `session_participants` validando que la suma no exceda la cantidad del artículo (**D12**).
   - `recordRefund`: devoluciones vinculadas a un pago sin borrar historial financiero.
   - `closeBillAndSession`: bloquea cierre con saldo pendiente, cierra `table_session`, revoca participantes activos y libera la mesa dejando el QR permanente activo (**D13**).
2. `src/modules/bills/routes.ts` (NUEVO): rutas de cliente (`/api/client/bill/request`, `/api/client/bill`, `/api/client/bill/splits`) y operación (`/api/staff/sessions/:sessionId/bill`, `/api/staff/bills/:billId`, `/payments`, `/close`, `/splits`, `/api/staff/payments/:paymentId/refunds`), conectadas a SSE (`bill.requested`, `bill.status_changed`, `table.session_changed`).
3. `tests/bills/bills-and-payments.test.ts` (NUEVO): 6 pruebas de integración verificando snapshots, división de cuenta, idempotencia, propinas, bloqueo de cierre con saldo pendiente, aislamiento RLS, reembolsos y revocación de participantes.
4. Resultado `npm test`: **5/5 suites, 41/41 pruebas aprobadas** en PostgreSQL 18.1. `npx tsc --noEmit`: **0 errores**.

## Sprint 4 — Pedidos, cocina y SSE en tiempo real (15 de diciembre de 2026)

1. `src/shared/realtime/sse.ts` (NUEVO): hub Server-Sent Events aislado por `restaurant_id` (y `session_id` para clientes), con heartbeat `keep-alive` y limpieza al desconectarse (D8).
2. `src/modules/orders/repository.ts` e `index.ts` (NUEVO):
   - `createOrder`: crea pedidos en `pending` (D7) con snapshots de `product_name`, `product_description`, `unit_price`, `tax_rate`, `tax_amount` (impuestos incluidos por defecto, D3), recalcula totales de `table_sessions` y escribe `audit_logs`.
   - `listKitchenQueue`: excluye pedidos `pending` hasta ser aprobados (D7).
   - `approveOrder`, `transitionOrderStatus` (máquina de estados estricta) y `cancelOrder` (motivo obligatorio, rol admin/owner para `in_preparing`/`ready`, sin borrar historial, D6).
3. `src/modules/orders/routes.ts` (NUEVO): endpoints SSE (`/api/staff/events`, `/api/client/events`), cliente (`POST/GET /api/client/orders`) y operación (`/api/staff/orders`, `/api/kitchen/queue`, `/approve`, `/status`, `/cancel`).
4. `src/modules/catalog/routes.ts`: emite evento SSE `product.availability_changed` al cambiar disponibilidad de producto.
5. `tests/orders/orders-and-kitchen.test.ts` (NUEVO): 5 pruebas cubriendo snapshots históricos (D3), aprobación/cola de cocina (D7), transiciones válidas e inválidas, cancelación auditada (D6), aislamiento RLS y rechazo en productos agotados o sesiones cerradas.
6. Resultado `npm test`: **4/4 suites, 35/35 pruebas aprobadas** en PostgreSQL 18.1. `npx tsc --noEmit`: **0 errores**.

## Sprint 3 — Catálogo de menú, autenticación de personal y Docker Compose (15 de diciembre de 2026)

1. `docker-compose.yml`: puertos parametrizados (`${DOCKER_PG_PORT:-5433}:5432`, `${DOCKER_PGBOUNCER_PORT:-6433}:6432`) para evitar conflictos con PostgreSQL 18.1 / PgBouncer locales en Windows; validado con `docker compose config`.
2. `migrations/005_menu_catalog.sql`:
   - Roles base (`platform_admin`, `restaurant_owner`, `restaurant_admin`, `waiter`, `kitchen`).
   - Tablas `menu_categories` y `products` con `FORCE ROW LEVEL SECURITY` y políticas RLS `NULLIF(..., '')::UUID`.
   - Función `app.get_user_memberships(UUID)` (`SECURITY DEFINER`) para resolver membresías activas en login sin otorgar lectura global a `saas_app`.
3. `src/shared/auth/staff-jwt.ts` y `src/shared/middleware/auth-middleware.ts`: JWT de personal, `requireStaffAuth(allowedRoles)` y `requireClientAuth`.
4. `src/modules/auth/routes.ts`: `POST /api/auth/login` con bcrypt y resolución de tenant desde BD (AGENTS.md regla 5).
5. `src/modules/catalog/repository.ts`, `index.ts` y `routes.ts`: CRUD de categorías/productos, búsqueda, disponibilidad y menú del cliente (`GET /api/client/menu`).
6. `tests/catalog/catalog-and-auth.test.ts` (NUEVO): 5 pruebas de integración cubriendo `FORCE RLS`, membresías/JWT, aislamiento cruzado entre restaurantes y filtro de disponibilidad.
7. Resultado `npm test`: **3/3 suites, 30/30 pruebas aprobadas** en PostgreSQL 18.1. `npx tsc --noEmit`: **0 errores**.

## Sprint 2 — QR, mesas y sesiones (15 de diciembre de 2026)

1. `migrations/004_session_participants_and_splits.sql`:
   - Índice único parcial `uq_table_sessions_one_open_per_table` (garantía en BD de máximo una sesión abierta por mesa, D13).
   - Tablas `session_participants` (D13) y `order_item_participant_split` (D12) con `FORCE ROW LEVEL SECURITY` y políticas RLS `NULLIF(..., '')::UUID`.
   - Función `app.resolve_qr_token(TEXT)` (`SECURITY DEFINER`) para resolver tokens QR opacos sin otorgar lectura cruzada a `saas_app`, con políticas `SELECT` mínimas para `saas_migrator` (sin `BYPASSRLS`).
2. `src/modules/tables/tables/repository.ts`: corregido `createTable` para usar `runWithRestaurant(restaurantId, ...)` + `createTableClient`.
3. `src/modules/tables/qr_tokens/repository.ts`: eliminados `withTransaction` sin contexto de tenant; agregado `resolveQrTokenPublic()`.
4. `src/modules/tables/participants/repository.ts` e `index.ts` (NUEVO): `registerOrGetParticipant`, `listActiveParticipants`, `isParticipantActive`, `revokeParticipantsBySession`.
5. `src/modules/tables/sessions/repository.ts`: `openSession` recibe `client` con contexto de tenant; `closeSession` bloquea cierre con `amount_pending > 0`, revoca participantes activos y libera la mesa conservando el QR permanente (D13).
6. `src/modules/tables/routes.ts`, `src/app.ts` (NUEVO) y `src/index.ts`: servidor Express con `helmet`, `cors`, `/health`, `POST /api/public/qr/:token/scan` y `GET /api/client/session` (protegido por device-token JWT y verificación de participante activo).
7. `tests/tables/qr-sessions.test.ts` (NUEVO): 8 pruebas de integración de mesas, QR (alta entropía, rotación, revocación), sesiones únicas, múltiples participantes, bloqueo de cierre con saldo pendiente, revocación de participantes al cierre y `FORCE RLS`.
8. Resultado `npm test`: **2/2 suites, 25/25 pruebas aprobadas** en PostgreSQL 18.1. `npx tsc --noEmit`: **0 errores**.

---

## Siguiente tarea concreta (al reabrir OpenCode)

1. Levantar PostgreSQL (local o `docker-compose up -d`).
2. Ejecutar migraciones en orden: `001_platform.sql`, `002_tenant_core.sql`, `003_rls_policies.sql`.
3. Ejecutar `npm run test:isolation`.
4. Verificar que todas las pruebas de aislamiento pasan.
5. Si pasan, marcar Sprint 1 como completado e iniciar Sprint 2 (QR, mesas y sesiones).

---

## Verificación en disco

Todos los archivos listados en esta bitácora fueron creados o modificados y guardados en `/home/alfonso/plan_saas_restaurantes/`. La compilación TypeScript pasó sin errores. No se declaró ninguna tarea como terminada sin pruebas reales contra PostgreSQL.

## Pedidos de sala, sincronización de cuentas y sesión de personal (16 de diciembre de 2026)

1. El panel de mesero permite seleccionar cualquiera de las mesas activas, capturar productos/cantidades/notas y enviar el pedido a cocina. La API valida la mesa en el tenant autenticado y abre una sesión si no existe una.
2. Cocina recibe estos pedidos en la cola habitual y los acepta antes de iniciar preparación.
3. Al crear un pedido QR o de sala, se sincronizan los artículos y el total de una cuenta previamente abierta para esa sesión. El mesero refresca su cuenta en vivo por SSE; pedidos de distintas sesiones no se mezclan.
4. Los tokens del personal y la cookie `staff_token` duran 12 horas. Los device-tokens QR conservan un vencimiento independiente.
5. Documentados los permisos y flujos en `docs/02_REQUERIMIENTOS_FUNCIONALES.md`, `docs/03_REGLAS_DE_NEGOCIO.md`, `docs/04_ROLES_Y_PERMISOS.md` y `docs/08_FLUJOS_NEGOCIO.md`.
6. Verificación de compilación: `npm run build` (backend) y `frontend/npm run build`. No se ejecutaron pruebas de integración ni se desplegó.

## Modalidad de servicio por pedido (16 de diciembre de 2026)

1. `orders.service_type` distingue `dine_in` (comer aquí) y `takeaway` (para llevar); migración `013_order_service_type.sql` asigna `dine_in` a pedidos existentes.
2. El cliente QR y el mesero eligen la modalidad en el formulario; cocina y seguimiento del mesero la muestran. Los pedidos pendientes del QR conservan esa opción al editarlos.
3. Documentado en requerimientos, reglas, modelo de datos y flujo de pedido. La migración no se ejecutó.


## Plan único \$799 MXN, Reportes exportables, Modal de salida y AWS Amplify (15 de diciembre de 2026)

1. **Plan único (`migrations/010_single_plan_799.sql`, `LandingPage.tsx`):**
   - Consolidación a un único plan mensual de **\$799 MXN / mes** y reubicación de la sección de precios inmediatamente debajo del Hero en `LandingPage.tsx`.
2. **Modales personalizados y UX (`ActionModal.tsx`, `StaffShell.tsx`, `AdminPage.tsx`, `ClientMenuPage.tsx`):**
   - Reemplazo de alertas nativas del navegador por `ActionModal` y confirmación explícita al cerrar sesión desde `StaffShell.tsx`.
   - Carga opcional de imagen en productos del menú (`AdminPage.tsx`) y descarga de recibo en PDF desde la vista del comensal (`ClientMenuPage.tsx`).
3. **Reportes y exportación (`src/modules/reports/repository.ts`, `AdminPage.tsx`):**
   - Pestaña renombrada a **Reportes** con filtro por rango de fechas, tabla **Registro de ventas** (`sales_records`) y exportación en **CSV** y **PDF** (`jsPDF`), retirando la bitácora de auditoría de la vista principal.
4. **Despliegue y seguridad (`amplify.yml`, `frontend/src/lib/api.ts`):**
   - Agregado `amplify.yml` con `appRoot: frontend` y cabeceras HTTP de seguridad, más soporte opcional de `VITE_API_BASE_URL` en `apiRequest`.
   - Auditoría `web-security-guard` aprobada (0 `console.*`, 0 `localStorage`/`sessionStorage`, consultas SQL parametrizadas, `helmet`, `cors` estricto y `rateLimit`).

## Preparación de despliegue Railway (16 de diciembre de 2026)

1. Actualizada D9: Railway queda seleccionado para el despliegue inicial; monolito, PostgreSQL y estrategia RLS se conservan.
2. Agregado `railway.toml` con Dockerfile raíz, readiness `/ready` y política de reinicio por fallo.
3. Añadido `/ready` para comprobar conectividad PostgreSQL; `/health` se conserva como liveness.
4. La configuración de `pg` permite usar referencias de host/puerto/base Railway junto con credenciales explícitas de `saas_app`.
5. `003_rls_policies.sql` ya no fija el nombre de base de datos al otorgar `CONNECT`; el script de Superadmin acepta URL administrativa.
6. Las vistas operativas y de cliente resincronizan el estado al abrir o reconectar SSE.
7. Documentada la preparación en `docs/13_DESPLIEGUE_RAILWAY.md`. No se ejecutaron migraciones ni despliegues.

## Cobro con propina opcional y landing con vista móvil

1. El modal de cobro del mesero permite elegir pago completo o parcial; los pagos parciales conservan el saldo pendiente y pueden repetirse.
2. Se añadió una selección explícita para registrar propina opcional por importe fijo. La propina sigue guardándose separada del consumo mediante el endpoint y el esquema de pagos existentes; no se añadió pasarela de pago ni se modificó el backend.
3. La landing reemplaza el simulador del hero por `assets/koma/logos/cel.png`; el Dockerfile copia el asset al contexto del frontend para empaquetarlo en el build de Railway.

## Aviso de solicitud de cuenta en el panel de mesero

1. Al recibir el evento SSE `bill.requested`, el panel avisa al mesero y abre la cuenta de esa sesión si no hay otro cobro abierto.
2. La mesa queda marcada como solicitud recibida y el modal muestra las opciones existentes para cobrar todo junto o por partes, además de la propina opcional.

## Pantallas de carga con skeleton y shimmer

1. Añadido el componente compartido `Skeleton.tsx` y la animación `koma-shimmer`, respetando `prefers-reduced-motion`.
2. Aplicado a la apertura del menú QR, resumen de cuenta, panel de sesión, administración, mesero, cocina y Superadmin para evitar pantallas vacías mientras llegan los datos.

## Verificación de correo del propietario

1. El registro envía por SMTP un enlace de verificación de un solo uso con expiración de 24 horas; el proveedor se configura mediante variables SMTP y no queda ligado a una marca.
2. Añadida la pantalla `/verificar-email`, el reenvío limitado de enlaces y estados de UI para el registro. Los tokens solo se exponen en ambientes no productivos.
3. La verificación y almacenamiento reutilizan la tabla y función `email_verification_tokens`/`app.verify_restaurant_email` de la migración 006. No se agregó migración nueva.
4. El login de propietarios exige correo verificado; los usuarios de empleados y el Superadmin conservan su autenticación actual.

## Desactivación temporal de la verificación de correo

1. Se quitó la dependencia de SMTP del registro y el propietario puede iniciar sesión sin `email_verified_at`.
2. El registro sigue creando el restaurante `pending`; el Superadmin debe activarlo antes de habilitar el acceso.
3. Se retiraron el formulario de reenvío, la ruta y la pantalla de verificación, así como el módulo SMTP y sus variables de entorno. La tabla y función ya existentes en la migración 006 se conservan para una implementación futura.

## Resiliencia y rediseño del panel Superadmin

1. Métricas, restaurantes y planes se cargan separados de la bandeja de contacto para que una migración pendiente no vacíe el panel.
2. Cuando faltan la tabla o funciones de la bandeja, la API devuelve un mensaje `503` que señala la migración `014_platform_contact_messages.sql`; el panel lo presenta como aviso local.
3. Se reorganizó la vista con resumen de estados, búsqueda de restaurantes, tarjetas de lectura rápida y estados vacíos explícitos. No se ejecutó ninguna migración ni despliegue.
