# Prompt inicial para iniciar la planeación

Lee primero `AGENTS.md` y después todos los documentos dentro de `docs/`. Tu tarea actual es actuar como analista de producto y arquitecto de software: prepara la planeación integral del producto. **No escribas código todavía.**

## Contexto del producto
Queremos vender a múltiples restaurantes una plataforma SaaS de menú digital y operación de pedidos. Cada restaurante tendrá su propio espacio privado, catálogo, mesas, códigos QR, trabajadores, pedidos, sesiones de consumo, cuentas y reportes. Los datos de un restaurante jamás deben ser visibles para otro.

El cliente llega al restaurante, escanea el QR colocado en una mesa, el sistema reconoce restaurante y mesa, consulta el menú, agrega productos al carrito y envía pedidos. Puede consultar el estado de sus pedidos, el consumo acumulado de la sesión y solicitar la cuenta. El personal recibe pedidos, los procesa, actualiza estados y registra el cobro. El administrador gestiona el restaurante y consulta reportes.

## Entregables que debes producir, en este orden

### 1. Resumen ejecutivo
Explica qué producto estamos construyendo, para quién, qué problema resuelve y cuál sería su propuesta de valor comercial.

### 2. Alcance
Separa:
- MVP imprescindible para lanzar un piloto.
- Versión posterior.
- Funciones que conviene dejar fuera inicialmente.
No agregues pagos en línea, facturación fiscal, inventario avanzado, delivery, reservas o integraciones externas al MVP sin justificarlo y pedir aprobación.

### 3. Actores, roles y permisos
Como mínimo analiza:
- Administrador de la plataforma SaaS (operador del servicio).
- Propietario/administrador del restaurante.
- Gerente, si se justifica.
- Mesero/empleado.
- Cocina.
- Cliente sin cuenta obligatoria.
Propón una matriz de permisos por módulo. Explica si un trabajador puede tener más de un rol y cómo se limita su acceso a un restaurante.

### 4. Flujos de negocio
Describe paso a paso:
- Alta de restaurante y configuración inicial.
- Alta de mesas y generación/impresión de QR.
- Escaneo QR y apertura de sesión de mesa.
- Consulta del menú y creación de pedido.
- Recepción, aceptación, preparación y entrega.
- Pedidos adicionales en la misma sesión.
- Solicitud de cuenta.
- Registro de pago, cierre de cuenta y liberación de mesa.
- Cancelaciones, artículos agotados y correcciones.
- Consulta de reportes.
Incluye casos alternativos y errores.

### 5. Diseño multi-tenant
Compara estrategias razonables (por ejemplo, base compartida con `tenant_id`/`restaurant_id`, esquemas separados o bases separadas). Recomienda una para el MVP y justifica seguridad, costos, operación y escalabilidad. Define cómo se obtiene el tenant desde la sesión autenticada y cómo se evita que el cliente manipule el identificador. Incluye pruebas para demostrar que un restaurante no puede leer ni modificar datos de otro.

### 6. Modelo de dominio y base de datos
Propón entidades, atributos esenciales, relaciones, restricciones e índices. Considera al menos:
- restaurants
- restaurant_settings
- users
- restaurant_memberships
- roles / permissions (o alternativa sencilla)
- tables
- table_qr_tokens
- table_sessions
- menu_categories
- products
- product_availability (si aplica)
- orders
- order_items
- order_status_history
- bills / checks
- payments
- audit_logs
- subscription_plans / subscriptions (solo si recomiendas incluir preparación SaaS en MVP)
Explica qué datos son globales y cuáles pertenecen a un restaurante. Presenta un ERD Mermaid. No asumas que el diseño final ya está aprobado.

### 7. Reglas de negocio críticas
Define reglas para:
- Una mesa puede tener una sola sesión abierta, salvo que propongas explícitamente dividir cuentas.
- Todos los pedidos de una visita se relacionan con la misma sesión.
- Una sesión cerrada no acepta pedidos nuevos.
- El precio y nombre se guardan como snapshot en cada artículo del pedido.
- Cambios de precio no modifican pedidos históricos.
- Cancelaciones y reembolsos se auditan.
- Pagos idempotentes y sin duplicados.
- Manejo de propinas, descuentos, impuestos y división de cuenta: identifica decisiones pendientes; no las inventes.
- Estados de pedido y transición permitida entre estados.
- Disponibilidad de productos.
- Horarios, zona horaria y moneda por restaurante.

### 8. QR y sesiones
Diseña el contenido lógico de un QR sin exponer IDs predecibles. Considera token aleatorio, revocación, regeneración, impresión, mesa desactivada, QR perdido y protección ante acceso remoto a una cuenta. Explica cómo se abre una sesión y cómo se evita que una persona de otra mesa consulte la cuenta. Señala qué controles adicionales hacen falta si el restaurante quiere que el cliente pueda ver el total desde su propio teléfono.

### 9. Arquitectura técnica
Propón una arquitectura inicial mantenible (considera monolito modular antes que microservicios). Compara tecnologías para frontend, backend, base de datos, almacenamiento de imágenes, autenticación, tiempo real, hosting, correo y observabilidad. No des por hecho un stack: recomienda uno, explica por qué y presenta una alternativa económica. Considera que el equipo puede ser pequeño y que el sistema debe poder mantenerse.

### 10. Seguridad, privacidad y cumplimiento
Incluye amenazas y mitigaciones: acceso cruzado entre tenants, robo/reuso de QR, fuerza bruta, sesiones, XSS, CSRF, SQL injection, abuso de APIs, fuga de imágenes, permisos, backups y secretos. Identifica obligaciones legales/fiscales que requieren validación local; no inventes asesoría legal.

### 11. Experiencia de usuario
Define pantallas principales para cliente, operación/cocina, administrador del restaurante y administrador SaaS. Prioriza móvil para cliente y tablet para operación. Describe estados vacíos, errores y accesibilidad básica.

### 12. Tiempo real y notificaciones
Compara WebSockets, SSE, polling u opciones administradas. Recomienda una solución proporcionada al MVP. Define qué eventos se actualizan y qué pasa si se pierde conexión.

### 13. Reportes y métricas
Diferencia ventas, cobros, reembolsos, descuentos, impuestos, costos y utilidad estimada. Define reportes mínimos y los datos necesarios para calcularlos. Evita llamar ganancia a ingresos brutos.

### 14. Backlog
Crea épicas e historias de usuario priorizadas (P0/P1/P2), con criterios de aceptación comprobables. Identifica dependencias y una secuencia de sprints orientativa, sin prometer fechas no sustentadas.

### 15. Pruebas y calidad
Incluye pruebas unitarias, integración, E2E, autorización por rol, aislamiento multi-tenant, concurrencia, idempotencia, pagos, QR, accesibilidad y rendimiento. Propón datos de prueba.

### 16. Despliegue y operación
Propón ambientes local, staging y producción; CI/CD; migraciones; logs; métricas; alertas; backups y restauración; dominio y subdominios por restaurante; almacenamiento de imágenes; estimación de costos por etapa con supuestos explícitos.

### 17. Riesgos, supuestos y preguntas
Haz una lista priorizada de riesgos, supuestos y decisiones que requieren respuesta del propietario del producto. No detengas todo el análisis por preguntas menores: avanza con supuestos claramente etiquetados.

## Formato de respuesta
- Escribe en español claro y profesional.
- Usa tablas cuando faciliten comparar.
- Usa diagramas Mermaid para arquitectura, flujos y ERD.
- Separa hechos confirmados, recomendaciones y decisiones pendientes.
- Para cada decisión técnica importante, explica el motivo y las consecuencias.
- Termina con una propuesta de plan de trabajo por fases y una lista corta de las decisiones que debo aprobar primero.

## Restricciones
No generes código de aplicación todavía. No instales dependencias. No crees servicios de pago. No configures infraestructura. No modifiques archivos existentes. Puedes proponer documentos adicionales y, si el usuario lo autoriza, guardarlos en `docs/`.
