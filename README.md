# Koma — Plataforma SaaS para Restaurantes

<p>
  <img src="assets/koma/logos/koma-logo-principal.png" alt="Koma — Plataforma SaaS para Restaurantes" width="240" />
</p>

Plataforma SaaS multi-restaurante para menú digital, pedidos por QR en mesa, operación de meseros y cocina en tiempo real, cuentas, pagos parciales, división de consumo, personal y reportes financieros.

---

## Stack tecnológico

- **Backend:** Node.js, TypeScript, Express 5, Zod, bcryptjs, JWT (`HttpOnly; SameSite=Strict`), Server-Sent Events (SSE).
- **Base de datos:** PostgreSQL con aislamiento multi-tenant mediante Row-Level Security (`RLS` + `FORCE ROW LEVEL SECURITY`) y contexto transaccional (`set_config`).
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, GSAP, Lucide Icons, `qrcode.react`, `jsPDF`.
- **Contenedores (opcional):** Docker Compose con PostgreSQL 16 y PgBouncer (`docker-compose.yml`).

---

## Estructura del proyecto

- `src/`: API modular (`auth`, `onboarding`, `platform`, `restaurant`, `tables`, `catalog`, `orders`, `bills`, `reports`, `audit`, `shared`).
- `migrations/`: migraciones SQL (`001_platform.sql` a `010_single_plan_799.sql`).
- `frontend/`: aplicación web y PWA para equipo/administración (desactivada en rutas de comensales `/m/:token`).
- `amplify.yml`: especificación de compilación y cabeceras de seguridad para desplegar el frontend en AWS Amplify Hosting.
- `tests/`: pruebas de aislamiento multi-tenant, QR/sesiones, catálogo/auth, pedidos/cocina, cuentas/pagos, reportes/auditoría, onboarding y seguridad HTTP.
- `scripts/`: utilidades (`create-migration.js`, `create-superadmin.js`).
- `assets/koma/logos/`: logotipos oficiales de la plataforma.
- `docs/`: especificaciones de arquitectura, modelo entidad-relación, flujos, reglas de negocio y bitácora.

---

## Vistas principales

- `/` — Landing informativa de Koma con plan único de \$799 MXN / mes.
- `/registro` — Solicitud de registro de restaurante (queda pendiente de alta por el administrador de plataforma).
- `/login` — Inicio de sesión para restaurantes (`correo`) y empleados (`usuario`).
- `/m/:token` — Menú móvil para comensales mediante QR (pedidos, estado en vivo, solicitud de cuenta y descarga de recibo en PDF).
- `/mesero` — Vista exclusiva de meseros (mesas, aprobación de pedidos QR, entregas y cobros).
- `/cocina` — Vista exclusiva de cocina (cola de preparación aprobada en tiempo real).
- `/admin` — Panel del propietario/administrador (menú con imagen opcional y costos, mesas y QR, equipo, reportes financieros con registro de ventas y exportación CSV/PDF, y configuración).
- `/saas` — Panel de plataforma (`platform_admin`: métricas globales, alta y pausa de restaurantes).

---

## Puesta en marcha local

1. **Variables de entorno:** copia `.env.example` a `.env` y ajusta tus credenciales locales de PostgreSQL y secretos JWT (nunca subas `.env` al repositorio).
2. **Base de datos:** crea la base `saas_restaurants` y ejecuta las migraciones en orden (`migrations/001_*.sql` a `migrations/010_*.sql`).
3. **Dependencias:**
   ```bash
   npm install
   cd frontend && npm install
   ```
4. **Levantar en desarrollo:**
   - Backend (`http://localhost:3000`): `npm run dev`
   - Frontend (`http://localhost:5173`): `cd frontend && npm run dev`
5. **Pruebas y compilación:**
   - Backend: `npx tsc --noEmit` y `npm test`
   - Frontend: `cd frontend && npm run build`

---

## Despliegue del Frontend en AWS Amplify

El repositorio incluye el archivo [amplify.yml](amplify.yml) configurado para monorepo (`appRoot: frontend`):

1. Conecta el repositorio en **AWS Amplify Hosting** seleccionando la rama `main` (Amplify detectará automáticamente `amplify.yml` en la raíz).
2. En **Environment variables**, define `VITE_API_BASE_URL` con la URL pública de tu backend (por ejemplo `https://api.tudominio.com`), o bien configura una regla de *Rewrite* `/api/<*>` → `https://api.tudominio.com/api/<*>` (`200 Rewrite`).
3. En **Rewrites and redirects**, agrega la regla SPA al final de la lista:
   - Origen: `/<*>`
   - Destino: `/index.html`
   - Tipo: `200 (Rewrite)`
4. En el backend, incluye el dominio de Amplify (`https://main.<app-id>.amplifyapp.com`) en `CORS_ORIGIN`.


---

## Despliegue completo en Railway (Docker)

El repositorio incluye un [Dockerfile](Dockerfile) multi-stage y [.dockerignore](.dockerignore) que compilan el frontend (`frontend/dist`) y el backend (`dist/`), sirviendo todo desde el mismo servidor Express (sin problemas de CORS ni cookies entre dominios):

1. En **Railway**, crea un proyecto nuevo conectando este repositorio de GitHub y agrega un servicio **PostgreSQL**.
2. En el servicio de la app, Railway detectará automáticamente el `Dockerfile` en la raíz.
3. Configura las variables de entorno en Railway:
   - `DATABASE_URL` (referencia al servicio PostgreSQL de Railway, o bien `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).
   - `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` (cadenas aleatorias largas).
   - `CORS_ORIGIN`: tu dominio público de Railway (ej. `https://tu-app.up.railway.app`).
   - `NODE_ENV=production`.
4. Ejecuta las migraciones `migrations/001_*.sql` a `migrations/010_*.sql` en la base PostgreSQL de Railway y crea tu Superadmin con:
   ```bash
   node scripts/create-superadmin.js "tu-correo@dominio.com" "TuPasswordSegura123!" "Tu Nombre"
   ```
