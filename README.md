# Koma — Plataforma SaaS para Restaurantes

Plataforma SaaS multi-restaurante para menú digital, pedidos por QR en mesa, operación de meseros y cocina en tiempo real, cuentas, pagos parciales, división de consumo, personal y reportes financieros.

---

## Stack tecnológico

- **Backend:** Node.js, TypeScript, Express 5, Zod, bcryptjs, JWT (`HttpOnly; SameSite=Strict`), Server-Sent Events (SSE).
- **Base de datos:** PostgreSQL con aislamiento multi-tenant mediante Row-Level Security (`RLS` + `FORCE ROW LEVEL SECURITY`) y contexto transaccional (`set_config`).
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, GSAP, Lucide Icons, `qrcode.react`.
- **Contenedores (opcional):** Docker Compose con PostgreSQL 16 y PgBouncer (`docker-compose.yml`).

---

## Estructura del proyecto

- `src/`: API modular (`auth`, `onboarding`, `platform`, `restaurant`, `tables`, `catalog`, `orders`, `bills`, `reports`, `audit`, `shared`).
- `migrations/`: migraciones SQL (`001_platform.sql` a `009_employee_username.sql`).
- `frontend/`: aplicación web y PWA para equipo/administración (desactivada en rutas de comensales `/m/:token`).
- `tests/`: pruebas de aislamiento multi-tenant, QR/sesiones, catálogo/auth, pedidos/cocina, cuentas/pagos, reportes/auditoría, onboarding y seguridad HTTP.
- `scripts/`: utilidades (`create-migration.js`, `create-superadmin.js`).
- `assets/koma/logos/`: logotipos oficiales de la plataforma.
- `docs/`: especificaciones de arquitectura, modelo entidad-relación, flujos, reglas de negocio y bitácora.

---

## Vistas principales

- `/` — Landing informativa de Koma.
- `/registro` — Solicitud de registro de restaurante (queda pendiente de alta por el administrador de plataforma).
- `/login` — Inicio de sesión para restaurantes (`correo`) y empleados (`usuario`).
- `/m/:token` — Menú móvil para comensales mediante QR (pedidos, estado en vivo y solicitud de cuenta).
- `/mesero` — Vista exclusiva de meseros (mesas, aprobación de pedidos QR, entregas y cobros).
- `/cocina` — Vista exclusiva de cocina (cola de preparación aprobada en tiempo real).
- `/admin` — Panel del propietario/administrador (menú y costos, mesas y QR, equipo, reportes financieros, auditoría y configuración).
- `/saas` — Panel de plataforma (`platform_admin`: métricas globales, planes, alta y pausa de restaurantes).

---

## Puesta en marcha local

1. **Variables de entorno:** copia `.env.example` a `.env` y ajusta tus credenciales locales de PostgreSQL y secretos JWT (nunca subas `.env` al repositorio).
2. **Base de datos:** crea la base `saas_restaurants` y ejecuta las migraciones en orden (`migrations/001_*.sql` a `migrations/009_*.sql`).
3. **Dependencias:**
   ```bash
   npm install
   cd frontend && npm install
   ```
4. **Crear operador de plataforma (opcional, para `/saas`):**
   ```bash
   node scripts/create-superadmin.js <email> <password> "Superadmin Koma"
   ```
5. **Levantar en desarrollo:**
   - Backend (`http://localhost:3000`): `npm run dev`
   - Frontend (`http://localhost:5173`): `cd frontend && npm run dev`
6. **Pruebas y compilación:**
   - Backend: `npx tsc --noEmit` y `npm test`
   - Frontend: `cd frontend && npm run build`
