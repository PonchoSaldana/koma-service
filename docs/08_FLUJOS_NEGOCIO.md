# Flujos de negocio — Segunda iteración y operación vigente

Diagramas de los procesos principales. Los flujos de pedidos, sesiones y cuentas de esta versión reflejan la operación actual.

---

## 1. Registro de restaurante y alta del primer administrador

Se contemplan dos vías: registro directo del propietario (self-registration) y alta manual desde el panel SaaS.

```mermaid
flowchart TD
    A[Inicio: propietario accede a "Registrar mi restaurante"] --> B{¿Vía de alta?}
    B -->|Self-registration| C[Formulario: nombre, email, dirección, moneda, zona horaria]
    B -->|Alta manual panel SaaS| D[Admin SaaS crea restaurante y primer administrador]
    C --> E[Sistema crea restaurant (status: pending/trial) + suscripción en prueba]
    D --> E
    E --> F[Se crea primer usuario: rol owner/restaurant_admin vinculado al restaurante]
    F --> G[Envío de correo de verificación de email]
    G --> H{¿Email verificado?}
    H -->|No| I[Acceso limitado: solo completar verificación]
    H -->|Sí| J[Asistente de configuración inicial: categorías, productos, mesas, QR]
    J --> K[Generación e impresión de QR por mesa]
    K --> L[Restaurante activo: listo para operar]
    style L fill:#e1f7e1,stroke:#2e7d32
```

**Caso alternativo / errores:**
- Email ya registrado → mensaje de error y opción de iniciar sesión.
- Restaurante suspendido por plataforma → no puede operar hasta que el admin SaaS lo reactive.
- Fallo al crear suscripción de prueba → restaurant queda en `pending`, se reintenta o se notifica al administrador.

---

## 2. Escaneo QR, apertura de sesión y vinculación del dispositivo

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente (móvil)
    participant API as API / Monolito
    participant DB as PostgreSQL (RLS)

    C->>API: Escanea QR → GET /mesa/{qr_token}
    API->>DB: Validar token QR activo + obtener restaurant_id, table_id
    alt Token inválido/revocado
        DB-->>API: Token no encontrado o inactivo
        API-->>C: Error: QR no válido o desactivado
    else Token válido
        API->>DB: ¿Existe sesión abierta para esta mesa?
        alt Sesión abierta
            DB-->>API: session_id existente
        else No hay sesión
            API->>DB: INSERT table_sessions (open)
            DB-->>API: session_id nuevo
        end
        API->>API: Registrar session_participant (device_fingerprint, participant_name opcional)
        API->>API: Emitir device-session JWT (restaurant_id, table_id, session_id, device_fingerprint, exp corto)
        API-->>C: Menú de la mesa + device-token
        C->>API: Peticiones posteriores (carrito, pedido, cuenta) con device-token
        API->>API: Verificar device-token pertenece a session_id reclamada
    end
```

**Múltiples participantes por sesión (D13):** varios clientes pueden escanear el mismo QR de una mesa. Cada uno crea su propio `session_participant` vinculado a la misma `table_session`. Todos sus pedidos se asocian a esa única sesión activa. La mesa no permite una segunda sesión mientras exista una abierta.

**Revocación/regeneración:** el admin revoca el token (`active=false`) y opcionalmente genera uno nuevo (`rotated_from`); los QRs impresos antiguos dejan de funcionar y las nuevas peticiones con el token viejo son rechazadas. Al cerrar una sesión, se revocan los device-tokens de los participantes de esa sesión, pero el QR permanente de la mesa permanece válido para nuevas sesiones.

---

## 3. Consulta del menú y creación de pedido

```mermaid
flowchart TD
    A[Cliente abre menú de su mesa] --> B[Consulta categorías y productos disponibles]
    B --> C[Agrega/quita productos y cantidades al carrito]
    C --> D[Añade observaciones opcionales]
    D --> E[Elige comer aquí o para llevar]
    E --> F[Confirma pedido]
    F --> G[API crea order con modalidad y snapshots]
    G --> H[API crea order_items con snapshots]
    H --> I[Pedido aparece en cocina como nuevo y pendiente de aceptación]
    I --> J[Cliente recibe folio y confirmación]
    J --> K[Cocina acepta: pending → accepted]
    K --> L[Pedido pasa a preparación]
    style L fill:#e1f7e1,stroke:#2e7d32
```

**Reglas críticas:**
- El precio y nombre se guardan como snapshot en `order_items`; cambios posteriores del catálogo no afectan este pedido.
- Los pedidos por QR aparecen inmediatamente en cocina con estado `pending`; cocina los acepta para comenzar su preparación. El mesero puede seguir supervisándolos.
- Mientras el pedido siga en `pending`, el cliente puede corregir productos, cantidades y notas. Después de aceptarlo, la API rechaza cambios.
- Si ya se copiaron los artículos a una cuenta solicitada, la edición se bloquea para proteger sus importes.

## 3.1 Pedido capturado por el mesero

```mermaid
flowchart TD
    A[Mesero consulta las mesas activas de su restaurante] --> B[Selecciona la mesa]
    B --> C{¿Tiene sesión abierta?}
    C -->|Sí| D[Usa la sesión existente]
    C -->|No| E[API abre una sesión para esa mesa]
    D --> F[Mesero selecciona productos y cantidades]
    E --> F
    F --> G[Mesero elige comer aquí o para llevar]
    G --> H[API crea pedido con modalidad y usuario del mesero como autor]
    H --> I[El pedido aparece en la misma cola de cocina que los pedidos QR]
    I --> J[Cocina acepta y prepara]
```

La mesa y el catálogo se consultan dentro del restaurante del usuario autenticado. Un ID de mesa enviado por el navegador nunca cambia el contexto del tenant.

---

## 4. Recepción, preparación y entrega de pedidos (cocina y mesero)

```mermaid
stateDiagram-v2
    [*] --> pending: pedido creado por QR o mesero
    pending --> accepted: cocina acepta; el mesero puede aprobar como alternativa
    accepted --> in_preparing: cocina inicia preparación (notificación SSE)
    in_preparing --> ready: cocina marca como listo
    ready --> delivered: mesero entrega al cliente
    ready --> cancelled: mesero/cocina cancela (agotado, error)
    cancelled --> [*]
    delivered --> [*]
```

**Cancelaciones:**
- El cliente puede solicitar la cancelación de un pedido o artículo.
- La autorización corresponde al mesero.
- Se registra quién solicita, quién autoriza (`cancelled_by`) y el motivo (`cancellation_reason`).
- No se eliminan pedidos ni movimientos históricos; se marca como `cancelled` y se audita.
- Si el pedido ya está en preparación, se requiere aprobación de administrador.

**Cocina:** ve pedidos nuevos y aceptados, productos, cantidades y notas; acepta pedidos, cambia estado a `in_preparing` / `ready` y filtra por estado y antigüedad.
**Mesero:** crea pedidos desde una mesa, marca pedidos listos como entregados, gestiona solicitudes de cuenta y autoriza cancelaciones.

**Casos alternativos:**
- Producto agotado durante la cocina → mesero notifica al cliente y cancela el artículo o el pedido completo; se registra auditoría.
- Cliente solicita cancelación → mesero evalúa según política; si el pedido ya está en preparación, se requiere aprobación de administrador.

---

## 5. Pedidos adicionales en la misma sesión

```mermaid
flowchart TD
    A[Cliente desea pedir más en la misma mesa] --> B[Reabre menú con su device-token de la sesión abierta]
    B --> C[Agrega productos al carrito]
    C --> D[Envía nuevo pedido vinculado a la misma table_session]
    D --> E[Se crea nueva order dentro de la sesión existente]
    E --> F[Se suma al consumo de la sesión]
    F --> G{¿Ya existe cuenta abierta?}
    G -->|Sí| H[Se sincronizan conceptos y total pendiente de la cuenta]
    G -->|No| I[Se incorporará al abrir la cuenta]
    H --> J[Cocina y mesero reciben el nuevo pedido por SSE]
    I --> J
    style J fill:#e1f7e1,stroke:#2e7d32
```

**Regla:** todos los pedidos de una visita se relacionan con la misma sesión. Una sesión cerrada no acepta pedidos nuevos.
La cuenta consolida los pedidos activos y actualiza su saldo incluso si el mesero ya tiene abierta la ventana de cobro.

---

## 6. Solicitud de cuenta, pagos parciales y cierre de cuenta

```mermaid
flowchart TD
    A[Cliente solicita la cuenta desde su teléfono o mesero la abre] --> B[API genera o recupera bill vinculada a table_session]
    B --> C[Se calculan subtotal, descuentos, impuestos y total desde las órdenes de la sesión]
    C --> D[Cliente/mesero elige método de pago y monto]
    D --> E[¿Propina?]
    E -->|Sí| F[Se registra importe fijo o porcentaje de propina, separado del consumo]
    E -->|No| G[Continúa con el pago]
    F --> G
    G --> H[Se registra payment con idempotency_key, método y monto]
    H --> I{¿amount_paid >= total_amount?}
    I -->|No (pago parcial)| J[Quedará en estado partially_paid; cliente puede seguir consumiendo o pagar después]
    I -->|Sí| K[Bill pasa a paid]
    K --> L[Se cierra la table_session (status: closed, closed_at)]
    L --> M[Mesa queda liberada para nueva sesión]
    M --> N[Emisión de comprobante de pago]
    style N fill:#e1f7e1,stroke:#2e7d32
```

**Reglas críticas:**
- Una cuenta recibe varios pagos (efectivo, tarjeta, transferencia); pagos parciales soportados.
- Las propinas son opcionales; se registran como importe fijo o porcentaje, almacenadas separadas del consumo y asociadas al pago correspondiente.
- Cierre de cuenta cierra la sesión; la siguiente visita inicia otra sesión.
- Idempotencia: `idempotency_key` evita doble cobro.
- No se almacenan datos completos de tarjetas.
- Anulaciones y reembolsos se auditan; no se borra historial financiero.

---

## 6.5 División de cuenta entre participantes (MVP)

```mermaid
flowchart TD
    A[Cuenta abierta con varios participantes en la sesión] --> B[Mesero o cliente selecciona productos/cantidades por participante]
    B --> C[Se registran asignaciones en order_item_participant_split: cada artículo o parte se asigna a un participant_id]
    C --> D[Cada participante elige su método de pago y monto personalizado]
    D --> E[Se registra un payment por participante con idempotency_key]
    E --> F[¿Suma de pagos >= total_amount de la cuenta?]
    F -->|No| G[Cuenta queda en partially_paid; saldo pendiente por asignar]
    F -->|Sí| H[Cuenta pasa a paid]
    H --> I[Se cierra table_session y se revocan device-tokens de los participantes]
    I --> J[Mesa liberada para nueva sesión]
    style J fill:#e1f7e1,stroke:#2e7d32
```

**Reglas de división (D12):**
- Cada participante puede pagar por productos o cantidades específicas asignados a él.
- Se admiten pagos por importe personalizado por participante, siempre que la suma no exceda el total de la cuenta y no genere inconsistencias.
- Control de pagos parciales y saldo pendiente por cuenta y por participante.
- Idempotencia: `idempotency_key` evita doble cobro de un mismo concepto.
- Trazabilidad completa: `audit_logs` registra asignaciones de productos, pagos por participante y ajustes de división.
- La sesión no se cierra mientras exista saldo pendiente en la cuenta.

---

## 7. Revocación y regeneración de código QR

```mermaid
flowchart TD
    A[Admin del restaurante accede a Mesas y QR] --> B[Selecciona mesa]
    B --> C{¿Qué acción?}
    C -->|Revocar| D[Marca table_qr_tokens.active = false; registra revoked_at y revoked_by]
    C -->|Regenerar| E[Crea nuevo token para la misma mesa; vincula rotated_from al anterior; desactiva el anterior]
    D --> F[QR impreso deja de funcionar; sesiones abiertas se mantienen o se cierran según política]
    E --> G[Se vuelve a imprimir el nuevo QR]
    F --> H[Fin]
    G --> H
    style H fill:#f9e1e1,stroke:#c62828
```

**Casos de error:**
- Mesa desactivada → sus tokens se revocan; no se abren sesiones nuevas.
- QR perdido/robado → revocar inmediatamente y regenerar.

---

## 8. Consulta de reportes

```mermaid
flowchart TD
    A[Admin del restaurante abre reportes] --> B[Selecciona rango de fechas y tipo de reporte]
    B --> C[API filtra por restaurant_id (RLS)]
    C --> D[Muestra ventas, cobros, descuentos, impuestos, devoluciones y utilidad estimada]
    D --> E[Exporta o visualiza gráficamente]
    style E fill:#e1f7e1,stroke:#2e7d32
```

**Nota:** el admin de plataforma ve métricas globales agregadas y auditadas, no datos operativos sensibles de cada restaurante.

---

## 9. Matriz de casos de error y alternativas resumida

| Proceso | Error típico | Comportamiento del sistema |
|---|---|---|
| Escaneo QR | Token revocado o inexistente | Rechazar con mensaje claro; no exponer si la mesa existe |
| Pedido | Producto no disponible | Rechazar artículo o pedido completo con motivo |
| Pago | Doble envío (idempotencia) | Rechazar segundo pago con misma `idempotency_key` |
| Cierre de cuenta | Cuenta ya pagada | Impedir doble cierre; devolver estado actual |
| Acceso cruzado | Cliente de mesa A consulta cuenta de mesa B | device-token y RLS impiden el acceso; registrar en auditoría |
| Restaurante suspendido | Intento de crear sesión/pedido | Bloquear operación; mostrar mensaje de suspensión |
| División de cuenta | Suma de asignaciones excede cantidad del artículo | Rechazar asignación; validar que suma de quantity_assigned ≤ quantity del order_item |
| División de cuenta | Doble cobro de mismo concepto | Rechazar payment con idempotency_key ya usado |
| Sesión | Intento de cerrar con saldo pendiente | Bloquear cierre; mostrar saldo restante por pagar |
