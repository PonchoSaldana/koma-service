# Estado del Proyecto — Koma (SaaS de Restaurantes)

**Plataforma:** Koma  
**Fecha:** 15 de diciembre de 2026  
**Sprint actual:** MVP Backend + Frontend Completo (Sprints 1–10 + Refinamiento UX/Seguridad)  
**Versión:** 2.1.0 (Migraciones 001–009 verificadas contra PostgreSQL 18.1)

---

## Resumen ejecutivo

Se completó y verificó la plataforma **Koma** (backend + frontend MVP) contra PostgreSQL 18.1 real en Windows:
- **Base de datos y migraciones (`001`–`009`):** esquema multi-tenant con `FORCE ROW LEVEL SECURITY` (D10), participantes por sesión (D13), división de cuenta (D12), catálogo de menú, onboarding y planes, operadores globales `platform_admins`, listado controlado de restaurantes y `users.username` para empleados.
- **Backend (`src/`):** Node.js + TypeScript + Express 5 + Pool singleton `pg`, cookies `HttpOnly; SameSite=Strict` (`staff_token` y `device_token`), rate limiting en endpoints públicos, validación UUID/URL, `bcrypt >= 12`, SSE aislado por restaurante/sesión, reportes financieros D11 con `cost_snapshot`, y borrado/archivado seguro de mesas.
- **Frontend (`frontend/`):** React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + GSAP + Lucide + `qrcode.react` con paleta oficial de **Koma** (Terracota `#E85D2A`, `#C94A1C`, `#FFF3EE`, `#FFFFFF`, `#F9F8F6`, `#E5E4E0`, `#52525B`, `#18181B` y estados semánticos) y logo principal `koma-sinfondo.png`.
- **Flujos clave:**
  - Landing sin tecnicismos con simulador interactivo (`Cliente / Mesero / Cocina`).
  - Registro de restaurantes con correo de negocio opcional y contraseña segura en vivo (`<PasswordInput>` con ojito); la cuenta queda `pending` hasta que el Superadmin (`/saas`) la dé de alta (`active`) o la pause por falta de pago (`suspended`).
  - Login unificado (`Restaurante` / `Entrar como empleado` con usuario y contraseña) y vistas estrictamente separadas: Mesero (`/mesero`), Cocina (`/cocina`), Administración (`/admin`) y Superadmin (`/saas`).
  - PWA instalable habilitada para el restaurante/equipo y bloqueada en rutas de comensales (`/m/:token`).
- **Repositorio:** `https://github.com/PonchoSaldana/saas-restaurantes` (rama `main`).

---

## Decisiones aprobadas (D1–D13)

| ID | Decisión | Valor aprobado |
|----|----------|----------------|
| D1 | Lenguaje y framework backend | Node.js + TypeScript, monolito modular, PostgreSQL, RLS |
| D2 | Registro de restaurantes | Self-registration + alta manual SaaS, estados pending/active; verificación de email temporalmente desactivada por falta de SMTP |
| D3 | Impuestos | Precios con impuestos incluidos por defecto, configurables por restaurante, snapshots en histórico |
| D4 | Métodos de pago | Efectivo, tarjeta (terminal física), transferencia, otros; pagos parciales; sin pasarela en línea; sin datos de tarjeta |
| D5 | Propinas | Opcionales, importe fijo o porcentaje, separadas del consumo, asociadas al pago, sin reparto automático |
| D6 | Cancelaciones | Cliente solicita, mesero autoriza, registro de quién/quién/motivo, sin borrar historial |
| D7 | Aprobación de pedidos | Requerida del mesero antes de cocina (`pending → accepted`), registro de quién aprobó |
| D8 | Mecanismo de tiempo real | SSE recomendado para notificaciones servidor→cliente/cocina/admin. WebSockets solo si hay necesidad bidireccional que SSE no cubre. |
| D9 | Proveedor de hosting y base de datos | Railway seleccionado para el despliegue inicial. Monolito Node.js + TypeScript en Docker, PostgreSQL Railway privado, SSE con una réplica y volumen persistente de imágenes para el piloto. Capacidad final pendiente de medir carga, usuarios concurrentes y presupuesto. |
| D10 | FORCE RLS en tablas críticas | Aprobado. Activar `FORCE ROW LEVEL SECURITY` en tablas multi-tenant. Rol de aplicación no elude RLS. |
| D11 | Alcance del reporte de utilidad estimada | Mostrar solo con costos suficientes y confiables. Diferenciar ventas, costos y utilidad estimada. No presentar como resultado contable definitivo. |
| D12 | División de cuenta en el MVP | Aprobada. Clientes pagan por separado, selección de productos/cantidades por persona, pagos parciales, idempotencia, trazabilidad, importe personalizado permitido. |
| D13 | Sesiones simultáneas por mesa | Una sesión activa por mesa, múltiples dispositivos/participantes asociados. Todos los pedidos a la misma sesión. No cerrar sesión con saldo pendiente. Revocar device-tokens al cierre, QR permanente no se invalida. |

---

## Decisiones pendientes (D14–D18)

| ID | Decisión | Estado |
|----|----------|--------|
| D14 | Pago en línea / pasarela de suscripción | Pendiente |
| D15 | Facturación electrónica CFDI | Pendiente |
| D16 | División de cuenta en la interfaz | Ahora en MVP (D12) |
| D17 | Inventario avanzado | Pendiente |
| D18 | Delivery y reservas | Pendiente |

---

## Sprint actual — Sprint 1: Fundación y multi-tenant

**Prioridades autorizadas:**
1. Configuración del proyecto Node.js + TypeScript ✅ (verificado con `npx tsc --noEmit`)
2. Estructura modular del backend ✅
3. Configuración de PostgreSQL y migraciones ✅ (ejecutadas en PostgreSQL 18.1 sin errores)
4. Roles de base de datos y estrategia multi-tenant ✅ (`saas_app` con `NOBYPASSRLS`, `saas_migrator` propietario)
5. Implementación de RLS, `FORCE RLS` y contexto transaccional mediante `set_config(..., true)` ✅ (probado contra PostgreSQL 18.1)
6. Preparación de PgBouncer ⚠️ (`docker-compose.yml` listo; Docker no instalado en Windows local)
7. Pruebas automatizadas de aislamiento entre restaurantes ✅ (**17/17 aprobadas**)

**Condiciones obligatorias del Sprint 1:**
- [x] Pruebas de aislamiento multi-tenant satisfechas → **17/17 aprobadas** (`npm run test:isolation`)
- [x] Rol de aplicación sin BYPASSRLS → **Verificado** (`rolsuper = false`, `rolbypassrls = false`)
- [x] Contexto de restaurante no filtra entre transacciones → **Verificado** con `set_config(..., true)` y `app.set_tenant_context()`
- [x] `FORCE ROW LEVEL SECURITY` en tablas multi-tenant (D10) → **Verificado** (`relforcerowsecurity = true`)
- [x] No implementar funcionalidades de otros sprints → Respetado
- [x] No modificar decisiones arquitectónicas aprobadas sin autorización → Respetado

---

## Archivos creados en esta sesión

### Configuración raíz
- `package.json` — Dependencias del proyecto (Node.js 20, TypeScript, pg, dotenv, bcryptjs, jsonwebtoken, zod, Jest)
- `tsconfig.json` — Configuración TypeScript estricto
- `jest.config.ts` — Configuración de pruebas con globalSetup/globalTeardown
- `.env.example` — Variables de entorno (DB, PgBouncer, JWT, CORS)
- `docker-compose.yml` — PostgreSQL 16 + PgBouncer (modo transacción)

### Código fuente (`src/`)
- `src/index.ts` — Punto de entrada, health check, verificación de RLS
- `src/shared/db/connection.ts` — Pool pg, `withTenantContext` (SET LOCAL), `withTransaction`, `assertTenantContext`
- `src/shared/db/index.ts` — Re-exportador
- `src/shared/middleware/tenant-middleware.ts` — `runWithRestaurant`, `validateUserRestaurantAccess`, `getRestaurantIdForUser`
- `src/shared/errors/index.ts` — Clases de error (AppError, NotFoundError, ValidationError, UnauthorizedError, ForbiddenError, TenantIsolationError, ConflictError)
- `src/modules/platform/users/repository.ts` — CRUD de usuarios (plataforma)
- `src/modules/restaurant/restaurants/repository.ts` — CRUD de restaurantes con contexto de tenant

### Carpetas de módulos creadas (vacías, para futuros sprints)
- `src/modules/platform/roles/`
- `src/modules/platform/subscriptions/`
- `src/modules/restaurant/memberships/`
- `src/modules/restaurant/settings/`
- `src/modules/tables/tables/`
- `src/modules/tables/qr_tokens/`
- `src/modules/tables/sessions/`
- `src/modules/orders/orders/`
- `src/modules/orders/order_items/`
- `src/modules/bills/bills/`
- `src/modules/bills/payments/`
- `src/modules/bills/refunds/`
- `src/modules/audit/audit_logs/`

### Migraciones SQL (`migrations/`)
- `001_platform.sql` — Tablas de plataforma: `users`, `roles`, `subscription_plans`
- `002_tenant_core.sql` — Tablas de tenant: `restaurants`, `restaurant_settings`, `restaurant_memberships`, `tables`, `table_qr_tokens`, `table_sessions`, `orders`, `order_items`, `bills`, `bill_items`, `payments`, `refunds`, `product_cost_history`, `subscriptions`, `audit_logs` + índices
- `003_rls_policies.sql` — Roles `saas_app` / `saas_migrator`, RLS habilitado en todas las tablas de tenant, políticas de aislamiento, función `app.set_tenant_context()`

### Pruebas (`tests/`)
- `tests/global-setup.ts` — Conecta a PostgreSQL, ejecuta las 3 migraciones
- `tests/global-teardown.ts` — Limpieza post-pruebas
- `tests/isolation/multi-tenant-isolation.test.ts` — Pruebas de aislamiento: RLS habilitado, lectura cruzada bloqueada, escritura cruzada bloqueada, contexto transaccional, usuario sin membresía

### Scripts (`scripts/`)
- `scripts/create-migration.js` — Generador de migraciones SQL

---

## Archivos modificados en esta sesión

- `docs/11_DECISIONES_PENDIENTES_APROBACION.md` — D1–D7 marcadas como aprobadas con sus valores; sección de decisiones pendientes actualizada
- `docs/06_ARQUITECTURA_REVISADA.md` — Backend definido como Node.js/TypeScript (sin opciones abiertas); sección de decisiones técnicas dividida en aprobadas y pendientes
- `docs/07_MODELO_ENTIDAD_RELACION.md` — `orders`: agregados `approved_by`, `approved_at`, `cancelled_by`, `cancelled_at`, `cancellation_reason`; `payments`: agregados `tip_amount`, `tip_percentage`, `received_by`; principios actualizados con propinas, aprobación y cancelaciones
- `docs/08_FLUJOS_NEGOCIO.md` — Flujo de pedido incluye aprobación del mesero antes de cocina; diagrama de estados actualizado; flujo de pagos incluye paso opcional de propina; reglas de cancelación auditadas
- `docs/09_MATRIZ_PERMISOS_Y_REGLAS_MVP.md` — Reglas 6-7 (aprobación y cancelación), regla 9 (impuestos incluidos), regla 13 (propinas), numeración corregida en secciones 3.4–3.8
- `docs/10_BACKLOG_ACTUALIZADO.md` — HU-3.1, HU-3.3, HU-4.2, HU-5.2 actualizados con criterios de aceptación reflectiendo decisiones D1–D7

---

## Archivos pendientes (para completar el Sprint 1)

| Tarea | Archivo(s) | Estado |
|-------|------------|--------|
| Ejecutar migraciones contra PostgreSQL real | `migrations/001_platform.sql`, `002_tenant_core.sql`, `003_rls_policies.sql` | Pendiente (no hay servidor PG) |
| Ejecutar pruebas de aislamiento | `tests/isolation/multi-tenant-isolation.test.ts` | Pendiente (no hay servidor PG) |
| Verificar `saas_app` sin BYPASSRLS | `migrations/003_rls_policies.sql` | Pendiente (no hay servidor PG) |
| Verificar contexto transaccional con PgBouncer | `src/shared/db/connection.ts`, `docker-compose.yml` | Pendiente (no hay servidor PG) |
| Implementar módulos restantes (tables, qr_tokens, sessions, orders, bills, payments, audit_logs) | Carpetas vacías en `src/modules/` | Pendiente (Sprint 2 en adelante) |

---

## Siguiente tarea concreta

**Al reabrir OpenCode, lo primero es:**

1. Verificar que exista un servidor PostgreSQL disponible (local o via `docker-compose up -d`).
2. Ejecutar las 3 migraciones en orden:
   ```bash
   psql -h localhost -p 5432 -U saas_restaurants -d saas_restaurants -f migrations/001_platform.sql
   psql -h localhost -p 5432 -U saas_restaurants -d saas_restaurants -f migrations/002_tenant_core.sql
   psql -h localhost -p 5432 -U saas_restaurants -d saas_restaurants -f migrations/003_rls_policies.sql
   ```
3. Ejecutar las pruebas de aislamiento:
   ```bash
   npm run test:isolation
   ```
4. Verificar que todas las pruebas pasan (especialmente: RLS habilitado, lectura cruzada bloqueada, escritura cruzada bloqueada, contexto transaccional no persiste).
5. Si las pruebas pasan, marcar el Sprint 1 como completado y pasar al Sprint 2 (QR, mesas y sesiones).

---

## Verificación de archivos en disco

Todos los archivos listados arriba fueron creados o modificados y guardados en disco en `/home/alfonso/plan_saas_restaurantes/`. La compilación TypeScript (`npx tsc --noEmit`) pasó sin errores. Las pruebas no se pudieron ejecutar por falta de servidor PostgreSQL, no por errores de código.

---

## Riesgos y notas

- **Crítico:** No se pueden completar las pruebas de aislamiento multi-tenant sin un servidor PostgreSQL. Este es un requisito obligatorio del Sprint 1 según la autorización formal.
- **Entorno actual:** WSL2 Ubuntu 24.04, usuario `alfonso` sin sudo, sin Docker disponible. Se intentó instalar PostgreSQL vía apt y binarios, sin éxito por falta de privilegios.
- **Node.js:** Instalado vía nvm (v20.20.2). Dependencias instaladas (331 paquetes).
