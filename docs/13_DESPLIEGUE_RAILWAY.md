# Preparación de despliegue en Railway — Koma

Esta guía prepara un primer ambiente Railway sin cambiar la arquitectura: un servicio Docker para el monolito (Express sirve también el frontend) y un servicio PostgreSQL. El servicio Koma debe permanecer con **una réplica** mientras SSE y las imágenes dependan del estado local.

> Esta guía no despliega ni ejecuta migraciones. El despliegue se inicia cuando el propietario conecte el repositorio y confirme los pasos en Railway.

## 1. Cambios preparados en el repositorio

- `railway.toml` selecciona el Dockerfile existente, `/ready` como health check y reinicio en caso de fallo.
- `/ready` verifica que PostgreSQL responda. `/health` permanece como comprobación básica del proceso.
- La conexión `pg` permite combinar la URL privada de PostgreSQL con usuario/contraseña explícitos de `saas_app`.
- La migración `003_rls_policies.sql` concede `CONNECT` a `saas_app` en la base actual, sin asumir que se llame `saas_restaurants`.
- `create-superadmin.js` acepta `DB_ADMIN_DATABASE_URL` o `DATABASE_URL` y también variables administrativas separadas.
- Cocina, mesero y comensal vuelven a cargar el estado vigente cuando `EventSource` abre o reconecta.

## 2. Crear los servicios en Railway

1. En Railway, crea un proyecto y un ambiente `production`.
2. Agrega PostgreSQL. Mantén la base privada; no agregues un dominio HTTP. Para correr las migraciones desde tu computadora, habilita temporalmente el TCP Proxy de PostgreSQL y desactívalo al terminar.
3. Agrega el repositorio como servicio. La raíz debe ser `/`. Railway detectará `railway.toml` y el `Dockerfile` raíz.
4. Configura el volumen del servicio Koma en `/app/uploads` para conservar imágenes entre despliegues. Empieza con una réplica y no habilites suspensión por inactividad para el ambiente operativo.
5. Genera un dominio HTTPS para el servicio Koma o asigna un dominio propio. Railway administra TLS para sus dominios y certificados de dominios personalizados.

## 3. Preparar PostgreSQL y aplicar el esquema

No conectes la API con el usuario administrador de PostgreSQL: un rol con privilegios de superusuario podría eludir RLS, incluso con `FORCE ROW LEVEL SECURITY`.

1. Obtén la URL administrativa temporal de PostgreSQL y guárdala en una variable de entorno local, no en Git ni en las variables permanentes de Koma:

   ```powershell
   $env:MIGRATION_DATABASE_URL = "<URL administrativa temporal de Railway>"
   ```

2. Revisa la URL y permisos en la consola antes de modificar la base. Ejecuta las once migraciones, en orden, una sola vez sobre una base vacía:

   ```powershell
   Get-ChildItem migrations\*.sql | Sort-Object Name | ForEach-Object {
     psql $env:MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f $_.FullName
     if ($LASTEXITCODE -ne 0) { throw "Falló $($_.Name); detener migraciones." }
   }
   ```

   La migración 003 crea `saas_app` y `saas_migrator`, cambia propietarios y establece las políticas. La migración 011 agrega el archivado de productos del catálogo. Si Railway rechaza `CREATE ROLE` o los cambios de propietario, detén el proceso: no continúes conectando la API como administrador para sortearlo. Confirma primero los privilegios disponibles para esa base.

3. Asigna una contraseña aleatoria nueva a `saas_app`. Desde `psql` conectado como administrador, usa el comando interactivo `\password saas_app`; luego guarda ese mismo valor como `DB_PASSWORD` del servicio Koma. No reutilices la contraseña de ejemplo del SQL.
4. Comprueba en una conexión de aplicación que `current_user` sea `saas_app`, que `rolbypassrls` sea falso y que las tablas tenant tengan RLS y FORCE RLS activados. No se ha probado todavía esta base Railway.
5. Cuando la conexión de la aplicación esté configurada, desactiva el TCP Proxy o elimina la exposición pública de PostgreSQL.

## 4. Variables del servicio Koma

En la pestaña Variables del servicio Koma, configura referencias con el nombre exacto del servicio PostgreSQL (aquí se supone que se llama `Postgres`):

| Variable | Valor |
|---|---|
| `DB_HOST` | `${{Postgres.PGHOST}}` |
| `DB_PORT` | `${{Postgres.PGPORT}}` |
| `DB_NAME` | `${{Postgres.PGDATABASE}}` |
| `DB_USER` | `saas_app` |
| `DB_PASSWORD` | Contraseña segura asignada al rol `saas_app` |
| `JWT_ACCESS_SECRET` | Secreto aleatorio de al menos 32 caracteres |
| `NODE_ENV` | `production` |
| `CORS_ORIGIN` | `https://<dominio público exacto de Koma>` |
| `DB_MAX_CONNECTIONS` | `10` (opcional; valor predeterminado actual) |
| `APP_BASE_URL` | `https://<dominio público exacto de Koma>` |
| `SMTP_HOST` | Host SMTP del proveedor transaccional |
| `SMTP_PORT` | `587` (o el puerto indicado por tu proveedor) |
| `SMTP_SECURE` | `false` para 587; `true` para 465 |
| `SMTP_USER` | Usuario SMTP del proveedor |
| `SMTP_PASSWORD` | Contraseña o clave SMTP secreta |
| `SMTP_FROM` | Remitente verificado, por ejemplo `Koma <no-reply@tu-dominio.com>` |
| `RATE_LIMIT_EMAIL_RESEND_MAX` | `5` reenvíos por hora y origen (opcional) |
| `RATE_LIMIT_EMAIL_VERIFY_MAX` | `20` verificaciones por 15 minutos y origen (opcional) |

Railway proporciona `PORT`; no lo fijes a un puerto distinto. No copies `DATABASE_URL` a Koma si contiene el usuario administrador. El código ahora permite conservar la URL como fuente de host/puerto y sobreescribir los campos con `DB_*`, pero configurar las cuatro referencias de conexión explícitas hace más visible qué rol se usa.

Para generar un secreto localmente con Node.js:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Configura un secreto nuevo directamente en Railway. No lo escribas en este documento, `.env.example`, Git ni capturas de pantalla.

No configures `VITE_API_BASE_URL` para el despliegue combinado: el cliente usa rutas relativas del mismo origen. El `CORS_ORIGIN` exacto debe coincidir con el dominio para evitar fallos si luego se separa el frontend.

El registro en producción requiere `APP_BASE_URL`, `SMTP_HOST` y `SMTP_FROM`; también agrega usuario y contraseña SMTP si tu proveedor los pide. Sin esa configuración, el endpoint de registro no crea una cuenta que no podría verificar. Tras registrar, el propietario debe abrir el enlace recibido en menos de 24 horas; la pantalla permite solicitar un nuevo enlace.

## 5. Crear el primer Superadmin

Hazlo desde tu computadora, con el TCP Proxy temporalmente activo y la URL administrativa en una variable local. El script acepta esa variable sin guardarla en el servicio de Koma:

```powershell
$env:DB_ADMIN_DATABASE_URL = "<URL administrativa temporal de Railway>"
node scripts/create-superadmin.js "admin@tu-dominio.com" "<contraseña segura>" "Nombre del administrador"
Remove-Item Env:DB_ADMIN_DATABASE_URL
```

Este usuario de conexión debe poder insertar en `users` y `platform_admins`. Si la política del servicio no permite esas operaciones, detén el paso y usa un procedimiento administrativo autorizado; no asignes privilegios de superusuario al rol de aplicación.

## 6. Desplegar Koma

Después de guardar variables, volumen y dominio:

- **Desde GitHub:** conecta el repositorio y rama en el servicio. Cada push a la rama configurada inicia el build de Dockerfile.
- **Desde Railway CLI:** desde la raíz del repositorio, enlaza el proyecto/ambiente y ejecuta `railway up` cuando quieras iniciar un despliegue.
- **Comandos del contenedor:** Railway usa el Dockerfile. El build hace `npm ci` y build de backend y frontend; el inicio es `node dist/index.js`.
- **Health check:** se define en `railway.toml` como `/ready`. La base y las migraciones deben estar disponibles antes de que pase la comprobación.

No configures las migraciones como comando de arranque: el servidor web no debe ejecutarlas en cada reinicio.

## 7. Comprobación manual posterior al despliegue

1. Abre `https://<dominio>/health` y `https://<dominio>/ready`; ambas deben responder `200`.
2. Revisa los logs de arranque y confirma conexión a PostgreSQL.
3. Inicia sesión como Superadmin y confirma que el servicio usa `saas_app`, no el usuario `postgres`.
4. Crea dos restaurantes de prueba y comprueba que la información de uno no aparece en el otro.
5. Escanea un QR de prueba, envía un pedido, revisa actualización en cocina/mesero, registra un pago de prueba y confirma que SSE se reconecta después de refrescar la página.
6. Sube una imagen y confirma que sigue disponible después de un redeploy.
7. Revisa el uso de recursos y configura alertas/límites de gasto en Railway.

## Límites conocidos del primer despliegue

- Una réplica: el hub SSE está en memoria y no distribuye eventos entre réplicas.
- Un volumen en `/app/uploads`: persiste imágenes, pero Railway no permite réplicas en servicios con volúmenes.
- Los logs son texto emitido a stdout/stderr; no hay todavía métricas estructuradas ni alertas de aplicación.
- El health check valida PostgreSQL durante el despliegue; no sustituye monitoreo continuo.
- Después de montar el volumen, prueba una subida real. Si el contenedor `node` recibe permiso denegado al escribir en el punto de montaje, revisa los permisos del volumen; Railway documenta `RAILWAY_RUN_UID=0` como workaround para contenedores no-root, pero usarlo hace correr el proceso como root y debe quedar como último recurso.
- Dominio, consumo, respaldos, recursos y permisos concretos de roles deben confirmarse en la cuenta/ambiente Railway del propietario.
