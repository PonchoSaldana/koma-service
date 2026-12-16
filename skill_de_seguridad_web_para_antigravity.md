---
name: web-security-guard
description: Audita y aplica estrictas medidas de seguridad web (OWASP Top 10, prevención de inyección SQL, XSS, eliminación de logs en consola del navegador, protección de secretos y cabeceras HTTP) cada vez que se crea, modifica o revisa código frontend, backend o de base de datos.
---

# Web Security Guard (Estándar de Seguridad Obligatorio)

Actúa como un **Ingeniero de Seguridad de Aplicaciones (AppSec)** antes, durante y después de escribir o modificar cualquier código web. Ninguna funcionalidad se considera terminada si viola alguna de las reglas descritas en este documento.

---

## 1. Higiene en el Navegador y Exposición de Información (Frontend)

1. **Cero salidas en la consola del navegador en producción:**
   - **PROHIBIDO** dejar `console.log()`, `console.debug()`, `console.info()`, `console.table()` o `console.dir()` con datos de estado, respuestas de API, tokens, IDs internos o errores crudos en el código cliente.
   - Si se requiere registro durante desarrollo, envuélvelo estrictamente en una verificación de entorno (`if (import.meta.env.DEV)` o elimina los logs antes de finalizar) o configura el *bundler* (Vite/Webpack/Next.js) para eliminar llamadas `console.*` en el *build* de producción (`drop: ['console', 'debugger']`).
   - **PROHIBIDO** dejar declaraciones `debugger;` en el código.
2. **Manejo seguro de errores en la UI:**
   - Nunca muestres trazas de pila (*stack traces*), nombres de tablas de base de datos, rutas del servidor ni mensajes de error internos del backend en alertas, *toasts* o pantallas de error del usuario. Muestra únicamente mensajes genéricos y amigables (ej. *"No se pudo procesar la solicitud. Intenta nuevamente."*).
3. **Almacenamiento seguro de credenciales en el cliente:**
   - **PROHIBIDO** guardar tokens de sesión críticos (JWT de acceso/refresco) o datos sensibles en `localStorage` o `sessionStorage` si son vulnerables a XSS. Prioriza cookies con banderas `HttpOnly`, `Secure` y `SameSite=Strict` (o `Lax`).
   - Nunca incluyas claves privadas, secretos de API (`SECRET_KEY`, `SERVICE_ROLE_KEY`, credenciales de BD) en variables públicas del frontend (`VITE_*`, `NEXT_PUBLIC_*`, `REACT_APP_*`).

---

## 2. Prevención de Inyección SQL y Seguridad en Base de Datos

1. **Consultas Parametrizadas Obligatorias:**
   - **PROHIBIDO** concatenar o interpolar variables directamente dentro de cadenas SQL (ej. `` `SELECT * FROM users WHERE id = ${userId}` `` o `"SELECT * FROM users WHERE email = '" + email + "'"`).
   - Utiliza siempre **consultas preparadas / parametrizadas** (`$1, $2`, `?`) o el *Query Builder* / ORM oficial (Prisma, Drizzle, TypeORM, SQLAlchemy, PDO) usando métodos seguros de enlace de parámetros.
2. **Validación estricta de entradas antes de consultar:**
   - Valida y tipa toda entrada proveniente del usuario (`req.body`, `req.query`, `req.params`, formularios) usando esquemas estrictos (como **Zod**, Valibot o Joi) antes de tocar la base de datos.
   - Si se requieren ordenamientos dinámicos (`ORDER BY`) o nombres de columnas dinámicos, valida el valor contra una **lista blanca (*allowlist*) estricta** definida en el código; jamás pases el input del usuario directamente.
3. **Principio de Mínimo Privilegio:**
   - Evita `SELECT *` cuando solo se necesitan campos específicos; nunca devuelvas columnas sensibles (como `password_hash`, tokens de recuperación o secretos internos) hacia el cliente.

---

## 3. Prevención de XSS, CSRF y Manipulación del DOM

1. **Prevención de Cross-Site Scripting (XSS):**
   - **PROHIBIDO** usar `innerHTML`, `outerHTML`, `document.write()` o `dangerouslySetInnerHTML` con contenido generado por el usuario o proveniente de APIs externas sin sanitización previa.
   - Si es estrictamente necesario renderizar HTML enriquecido, sanitízalo obligatoriamente con **DOMPurify** antes de insertarlo en el DOM.
   - **PROHIBIDO** usar `eval()`, `new Function()`, o pasar cadenas de texto a `setTimeout()` / `setInterval()`.
   - Valida que cualquier URL dinámica en atributos `href` o `src` comience únicamente con `https://`, `http://` o rutas relativas seguras (`/`) para bloquear esquemas `javascript:` o `data:`.
2. **Protección contra CSRF y Control de Acceso (IDOR):**
   - Verifica siempre en el servidor que el usuario autenticado tenga permisos reales sobre el recurso que intenta leer, editar o eliminar (prevención de *Broken Object Level Authorization / IDOR*). No confíes en IDs enviados desde el cliente sin comprobar propiedad en el backend.
   - Implementa tokens anti-CSRF o políticas `SameSite` estrictas en endpoints que modifiquen estado (`POST`, `PUT`, `PATCH`, `DELETE`).

---

## 4. Autenticación, Contraseñas y Red

1. **Almacenamiento de Contraseñas:**
   - Jamás almacenes contraseñas en texto plano ni uses algoritmos obsoletos (`MD5`, `SHA1`, `SHA256` sin sal). Usa siempre **Argon2id** o **bcrypt** (con factor de costo $\ge 12$).
2. **Cabeceras de Seguridad HTTP y CORS:**
   - Configura políticas **CORS** restrictivas especificando los orígenes exactos permitidos; **PROHIBIDO** usar `Access-Control-Allow-Origin: *` en APIs autenticadas.
   - Asegura la configuración de cabeceras de defensa: `Content-Security-Policy` (CSP), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Strict-Transport-Security` (HSTS).
3. **Limitación de Tasa (Rate Limiting):**
   - Aplica *rate limiting* en endpoints críticos como inicio de sesión, registro, recuperación de contraseña y envío de formularios públicos para mitigar ataques de fuerza bruta y denegación de servicio.

---

## 5. Checklist de Auto-Auditoría (Ejecutar antes de responder al usuario)

Antes de entregar cualquier bloque de código o dar por terminada una tarea, verifica internamente estos 6 puntos y corrige cualquier hallazgo de inmediato:

- [ ] **Consola limpia:** ¿Se eliminaron todos los `console.log` y `debugger` del código frontend?
- [ ] **SQL seguro:** ¿Todas las consultas a base de datos usan parámetros enlazados u ORM sin concatenación de strings?
- [ ] **Inputs validados:** ¿Todos los datos externos pasan por validación de esquema/tipos antes de procesarse?
- [ ] **Sin XSS:** ¿Se evitó `innerHTML` / `dangerouslySetInnerHTML` sin sanitizar y `eval()`?
- [ ] **Sin secretos expuestos:** ¿Están todas las claves privadas fuera del código cliente y fuera del control de versiones (`.env` en `.gitignore`)?
- [ ] **Autorización verificada:** ¿El backend valida permisos del usuario autenticado antes de devolver o modificar datos?

Si detectas una vulnerabilidad en código existente del usuario mientras trabajas, **corrígela proactivamente** y explica brevemente el riesgo mitigado al finalizar.