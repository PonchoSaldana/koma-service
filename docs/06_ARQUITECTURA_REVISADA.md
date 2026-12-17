# Arquitectura revisada — Segunda iteración

Este documento actualiza la propuesta de arquitectura tras la aprobación conceptual. Sigue siendo una propuesta de planeación: no hay código ni migraciones definitivas.

---

## 1. Estilo arquitectónico

**Monolito modular** (regla obligatoria de AGENTS.md, punto 18). Un único despliegue con módulos claramente separados por dominio (catálogo, mesas/QR, sesiones, pedidos, cuentas/pagos, comercial, reportes, auditoría). Comunicación entre módulos mediante llamadas in-process o buses de eventos internos; frontera neta lista para extraer un módulo a servicio independiente solo si se demuestra necesidad.

Motivo: equipo pequeño, costo operativo bajo, transacciones ACID simples entre módulos del mismo restaurante, despliegue sencillo. Riesgo aceptado: acoplamiento inicial; mitigado con límites de módulo claros y pruebas de aislamiento.

---

## 2. Stack tecnológico recomendado

| Capa | Opción recomendada | Alternativa económica | Motivo principal |
|---|---|---|---|
| Backend / API | Node.js (TypeScript) | — | Madurez, ecosistema, velocidad de desarrollo, JSON nativo |
| Base de datos | PostgreSQL 15+ | PostgreSQL 14 | RLS nativo, JSONB, integridad, amplia experiencia |
| Connection pooling | PgBouncer (transaction mode) o pool nativo del driver | Pool del driver | Reutiliza conexiones; el contexto de tenant se establece por transacción |
| Frontend cliente | PWA / web responsive (React o Vue) | PWA ligero | Móvil primero, sin instalación, QR abre URL |
| Frontend operación/admin | Web React/Vue (tablet/desktop) | Mismo | Mesa de mesero, cocina, administración |
| Autenticación | Sesiones server-side + JWT de corto plazo | JWT único | Sesiones seguras, revocables, MFA opcional futuro |
| Tiempo real | SSE (Server-Sent Events) recomendado, si la implementación y configuración del servidor lo permiten | Polling largo | Notificaciones servidor→cliente, cocina y admin sin complejidad de WebSockets |
| Almacenamiento imágenes | S3 compatible (MinIO local / almacenamiento en VPS) | Sistema de archivos + backup | Fotos de productos, logos, QR para imprimir |
| Correo transaccional | Servicio gestionado o SMTP propio (futuro) | Pendiente de implementar | Verificación de email, avisos y restablecimiento quedan diferidos |
| Observabilidad | Logs estructurados + métricas básicas | Logs de archivo + monitoreo del proveedor | Trazabilidad de pagos y auditoría |
| Hosting (frontend y backend) | **Railway** (despliegue inicial seleccionado) | Hostinger VPS | Despliegue del Dockerfile existente, dominio HTTPS administrado y servicios conectados por red privada; requiere limitar réplicas por SSE y volumen |
| Base de datos | PostgreSQL privado en Railway | PostgreSQL autogestionado en VPS | Mantiene PostgreSQL/RLS; verificar permisos de roles y usar `saas_app` desde la API |
| Contenedores | Dockerfile existente en Railway | Docker Compose autogestionado | Mantiene un único contenedor de aplicación y despliegue repetible |

**Decisión de hosting actualizada:** Railway se seleccionó para el despliegue inicial (D9 actualizado el 16 de diciembre de 2026). El tamaño de los servicios se ajustará después de observar carga, conexiones SSE y uso de imágenes. Las migraciones usarán un usuario administrativo; la aplicación se conectará como `saas_app` para conservar RLS.

---

## 3. Modelo de contenedores (C4 simplificado)

```mermaid
graph TB
    subgraph Cliente["Cliente (móvil, PWA)"]
        C1[Navegador escanea QR]
    end
    subgraph Operacion["Operación restaurante (tablet/desktop)"]
        O1[Panel mesero]
        O2[Panel cocina]
    end
    subgraph SaaS["Panel plataforma SaaS (admin global)"]
        S1[Administrador de plataforma]
    end
    subgraph API["API monolito modular"]
        A1[Autenticación y sesiones]
        A2[Contexto de tenant]
        A3[Módulo QR y mesas]
        A4[Módulo sesiones y pedidos]
        A5[Módulo cuentas y pagos]
        A6[Módulo catálogo]
        A7[Módulo comercial y planes]
        A8[Módulo reportes y financieros]
        A9[Auditoría]
    end
    subgraph Pool["Pool de conexiones PostgreSQL"]
        P1[PgBouncer / driver pool]
    end
    subgraph DB["PostgreSQL (esquema compartido, RLS)"]
        D1[Tablas con restaurant_id + RLS]
        D2[Tablas de plataforma (sin restaurant_id)]
        D3[Tabla de auditoría]
    end
    subgraph Ext["Externos"]
        E1[Correo transaccional]
        E2[Almacenamiento de imágenes]
        E3[Impresora térmica (futuro)]
    end

    C1 -->|HTTPS + JWT + device-token| API
    O1 -->|HTTPS + JWT| API
    O2 -->|HTTPS + JWT| API
    S1 -->|HTTPS + JWT| API
    API -->|SET LOCAL restaurant_id + RLS| P1
    P1 -->|conexión reutilizada| DB
    API --> Ext
```

---

## 4. Multi-tenant con PostgreSQL RLS

### Estrategia elegida
**Esquema compartido, una base de datos, columna `restaurant_id` en todas las tablas de tenant, Row-Level Security (RLS) habilitada.**

| Estrategia | Ventaja | Desventaja | Veredicto MVP |
|---|---|---|---|
| Esquema compartido + RLS | Bajo costo, una sola base, migraciones simples, consultas cruzadas de plataforma posibles | Riesgo de configuración errónea de RLS; vecino ruidoso mitigado con índices | **Seleccionada** |
| Esquemas por restaurante | Aislamiento físico fuerte | Alto operativo, migraciones complejas, costo elevado | Descartado para MVP |
| Bases separadas por restaurante | Máximo aislamiento | Muy costoso, difícil de mantener | Descartado para MVP |

### Cómo se configura el contexto del restaurante por transacción

1. El cliente envía su identidad (JWT de sesión) y, cuando aplica, el restaurante se resuelve desde el token de membresía del usuario autenticado o desde el token QR válido. **Nunca se confía en un `restaurant_id` enviado libremente por el navegador.**
2. Al hacer checkout de una conexión del pool, la aplicación ejecuta dentro de la misma transacción:
   ```sql
   SET LOCAL app.current_restaurant_id = 'uuid-del-restaurante';
   ```
   `SET LOCAL` asegura que el contexto dure solo la transacción y se descarte al hacer COMMIT/ROLLBACK, lo cual es seguro con pool en modo transacción.
3. Las políticas RLS leen `current_setting('app.current_restaurant_id', true)`.
4. Al devolver la conexión al pool, se reseten las variables de sesión (o se cierra la conexión) para evitar fuga de contexto entre tenants.

### Políticas RLS (representativas)

```sql
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_tenant_isolation ON orders
  USING (restaurant_id = current_setting('app.current_restaurant_id', true));
```

- El rol de aplicación no es propietario de las tablas, por lo que RLS se aplica.
- Un rol de superadministrador de plataforma puede omitir RLS (propietario de tabla o `BYPASSRLS`) solo para operaciones de soporte auditado, nunca para operaciones rutinarias de restaurante.
- `FORCE RLS` se activa en tablas críticas (D10 aprobado) para reforzar el aislamiento incluso cuando el propietario de la tabla sea el rol de aplicación.

### Connection pooling y contexto

- Modo **transacción** de PgBouncer recomendado: `SET LOCAL` dentro de la transacción, sin depender de persistencia de sesión.
- Si se usa modo sesión, la aplicación debe establecer el contexto al retirar la conexión y resetarlo al devolverla.
- Nunca se almacena `restaurant_id` en una variable de sesión persistente del pool entre transacciones de distinto tenant.

### Pruebas automatizadas de aislamiento multi-tenant (criterio de aceptación)

Se deben incluir en el conjunto de pruebas de integración:

1. **Lectura cruzada bloqueada:** con contexto de restaurante A, intentar `SELECT` de una mesa, sesión, pedido o cuenta del restaurante B → resultado vacío o error de permiso.
2. **Escritura cruzada bloqueada:** con contexto de A, intentar `UPDATE/INSERT` sobre datos de B → 0 filas afectadas o error.
3. **RLS habilitado:** verificar que cada tabla de tenant tiene `rowsecurity = true` y al menos una política.
4. **Contexto por transacción:** verificar que después de COMMIT el contexto no persiste en la conexión reutilizada del pool para otro tenant.
5. **Usuario sin membresía:** intento de acceso a cualquier restaurante → denegado.

---

## 5. Seguridad QR

### Contenido lógico del QR

El QR no contiene IDs secuenciales ni `restaurant_id` ni `table_id` en texto claro. Contiene un **token aleatorio de alta entropía** (mínimo 256 bits, URL-safe Base64) asociado a una mesa.

URL ejemplo: `https://app.plataforma.com/m/{qr_token}` o `https://{slug-restaurante}.plataforma.com/m/{qr_token}`

### Entidad `table_qr_tokens`

| Campo | Descripción |
|---|---|
| id | PK |
| restaurant_id | FK a restaurants |
| table_id | FK a tables |
| token | token aleatorio único, indexado |
| active | booleano, activa/inactiva |
| expires_at | opcional, expiración programada |
| revoked_at | timestamp de revocación |
| revoked_by | quién revocó |
| rotated_from | FK al token previo (cadena de rotación) |
| scan_count | contador de escaneos |
| last_scanned_at | último escaneo |
| created_at | creación |

### Apertura de sesión y vinculación dispositivo-sesión

1. Cliente escanea QR → backend valida el token, obtiene `restaurant_id` y `table_id`.
2. Si la mesa tiene una sesión abierta, se reutiliza; si no, se crea una nueva `table_session` vinculada a esa mesa y restaurante.
3. Se emite un **device-session token** (JWT de corta vida) firmado por el servidor, con claims: `restaurant_id`, `table_id`, `session_id`, `device_fingerprint`, `exp`.
4. Las subsiguientes peticiones del cliente (ver menú, agregar al carrito, enviar pedido, pedir cuenta) deben incluir este device-token. El servidor verifica que el device-token pertenezca a la sesión y mesa reclamadas.
5. Esto impide que un cliente de la mesa 1 consulte la cuenta de la mesa 2, incluso si adivina o intercepta un identificador de sesión ajeno.

### Revocación y regeneración de códigos QR

- **Revocación:** el administrador del restaurante marca el token como `active = false`, registra `revoked_at` y `revoked_by`. Cualquier QR impreso con ese token deja de funcionar inmediatamente. Las sesiones abiertas pueden mantenerse hasta su cierre natural o ser cerradas, según política del negocio.
- **Regeneración:** se crea un nuevo token para la misma mesa, se vincula al previo mediante `rotated_from`, se desactiva el anterior y se vuelve a imprimir el QR.
- **Mesa desactivada:** la mesa se marca inactiva; sus tokens se revocan; no se pueden abrir sesiones nuevas.
- **Protección de acceso remoto:** el device-token acota el acceso a la sesión desde un dispositivo concreto; combinado con RLS por restaurante, evita acceso a cuentas ajenas.

---

## 6. Tiempo real

**Recomendado para MVP:** SSE (Server-Sent Events) para notificaciones del servidor hacia clientes, cocina y panel administrativo. WebSockets solo se evaluará si existe una necesidad bidireccional que SSE no cubra.

Eventos clave que deben actualizarse en tiempo real:

- Nuevo pedido / cambio de estado de pedido (cocina y mesero).
- Solicitud de cuenta y cambio de estado de cuenta.
- Cambio de estado de mesa / sesión (abierta, cerrada, ocupada, liberada).
- Producto marcado disponible/no disponible.

División de cuenta: eventos de asignación de productos a participantes y actualización de saldo por participante cuando se aplique.

Si se pierde la conexión, el cliente recupera el estado al reconectar mediante consulta normal al API (estrategia de recuperación por estado, no dependencia exclusiva del canal en tiempo real).

---

## 7. Seguridad general (resumen de esta iteración)

- Contraseñas con hash robusto (bcrypt/argon2).
- Sesiones seguras (cookies HttpOnly, SameSite, JWT de corta vida, rotación).
- Autorización del lado servidor; RLS como segunda línea de defensa.
- Validación de entrada, protección contra SQL injection (consultas parametrizadas/ORM), XSS, CSRF.
- Rate limiting en endpoints públicos (registro, login, escaneo QR).
- Registros de auditoría inmutables para pagos, cierres de cuenta, anulaciones y cambios de estado.
- Copias de seguridad cifradas y probadas; secretos fuera del repositorio (`.env.example` sin valores reales).

---

## 8. Decisiones técnicas

### Aprobadas

- Lenguaje/framework del backend: **Node.js y TypeScript**.
- Tiempo real: **SSE recomendado**, si la implementación y configuración del servidor lo permiten (D9).
- Hosting: **Railway** (D9). Backend Node.js + TypeScript en Docker y PostgreSQL privado como servicio separado.
- Capacidad de servicios Railway: **pendiente** hasta observar carga, concurrencia y presupuesto (D9).
- Impuestos: **incluidos en el precio por defecto**, configurables por restaurante.
- Métodos de pago MVP: **efectivo, tarjeta (terminal física), transferencia, otros**. Sin pasarela de pago en línea.
- Propinas: **opcionales**, importes fijos o porcentajes, almacenadas separadas del consumo, asociadas al pago.
- Aprobación de pedidos: **requerida del mesero** antes de enviar a cocina (`pending → accepted`).
- Cancelaciones: **cliente solicita, mesero autoriza**, con registro de quién solicita, quién autoriza y motivo.
- Registro de restaurantes: **self-registration y alta manual SaaS**. La verificación de email está desactivada temporalmente; el alta pública permanece `pending` hasta que el Superadmin la active.
- FORCE RLS: **activado** en tablas multi-tenant críticas; rol de aplicación no elude RLS (D10).
- Utilidad estimada: **solo con costos suficientes y confiables**; diferenciar ventas, costos y utilidad estimada; no presentar como resultado contable definitivo (D11).
- División de cuenta: **aprobada para el MVP**; clientes pagan por separado, control de pagos parciales y saldo pendiente, idempotencia, trazabilidad (D12).
- Sesiones: **una sesión activa por mesa, múltiples dispositivos/participantes** asociados; tokens de sesión revocados al cierre, QR permanente no se invalida (D13).

### Pendientes

1. Tamaño y recursos de los servicios Railway — pendiente estimación de carga, usuarios concurrentes y presupuesto (D9).
2. Impresión de comandas en cocina desde el inicio — pendiente definir.
3. Validación legal externa LFPDPPP antes de publicar aviso de privacidad — pendiente.
