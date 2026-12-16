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
- `migrations/`: migraciones SQL (`001_platform.sql` a `013_order_service_type.sql`).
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
- `/m/:token` — Menú móvil para comensales mediante QR (pedidos editables antes de que cocina los acepte, solicitud de cuenta y recibo PDF con logo).
- `/mesero` — Vista exclusiva de meseros (selección de mesas, pedidos manuales enviados a cocina, seguimiento de pedidos QR, entregas y cobros).
- `/cocina` — Vista exclusiva de cocina (aceptación de pedidos nuevos QR o de sala y cola de preparación en tiempo real).
- `/admin` — Panel del propietario/administrador (alta, edición y archivado de platillos y categorías; imágenes y costos; mesas y QR; equipo; reportes; impuestos y logo del recibo).

Los restaurantes nuevos usan 0% como tasa de impuesto predeterminada. La migración `012_tax_default_zero.sql` cambia los valores por defecto de la base, pero conserva la tasa configurada en cada restaurante existente; en `/admin` puede ajustarse la tasa y aplicarse al catálogo del restaurante. Los recibos históricos conservan sus snapshots.

Los pedidos pueden marcarse como **comer aquí** o **para llevar**. Los tokens de sesión del personal duran 12 horas. Cada cuenta de mesa consolida los pedidos activos de la sesión y se sincroniza al recibir pedidos adicionales.
- `/saas` — Panel de plataforma (`platform_admin`: métricas globales, alta y pausa de restaurantes).

---

## Puesta en marcha local

1. **Variables de entorno:** copia `.env.example` a `.env` y ajusta tus credenciales locales de PostgreSQL y secretos JWT (nunca subas `.env` al repositorio).
2. **Base de datos:** crea la base `saas_restaurants` y ejecuta todas las migraciones en orden (`migrations/001_*.sql` a `migrations/013_*.sql`).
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

## Preparación de despliegue en Railway

El [Dockerfile](Dockerfile) compila el backend y el frontend en una imagen, y Express sirve ambos desde el mismo origen. La configuración y la secuencia segura de preparación están en [docs/13_DESPLIEGUE_RAILWAY.md](docs/13_DESPLIEGUE_RAILWAY.md). La guía no ejecuta migraciones ni despliega automáticamente.
