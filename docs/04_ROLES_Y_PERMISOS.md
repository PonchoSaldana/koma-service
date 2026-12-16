# Roles y permisos preliminares

| Módulo | Admin plataforma | Admin restaurante | Personal | Cocina | Cliente |
|---|---|---|---|---|---|
| Gestionar restaurantes | Sí | Solo el propio | No | No | No |
| Menú y categorías | Soporte limitado/auditado | Sí | No | Solo lectura necesaria | Lectura pública |
| Mesas y QR | Soporte limitado/auditado | Sí | Lectura operativa | Lectura operativa | Solo su mesa |
| Pedidos | Métricas/soporte controlado | Sí | Puede seleccionar mesas activas y crear pedidos; entrega y cancelación según estado | Aceptar pedidos nuevos y preparar | Crear pedidos y editar mientras estén pendientes |
| Cuentas y pagos | Sin acceso rutinario | Sí | Según permiso | No | Consulta de su sesión |
| Trabajadores | No | Sí | No | No | No |
| Reportes | Globales agregados | Solo su restaurante | Según permiso | No | No |

Los roles son una propuesta inicial. El agente debe recomendar si conviene RBAC con permisos configurables o roles fijos en el MVP. Todo trabajador debe tener una membresía explícita a un restaurante. Nunca se debe conceder acceso solo porque el usuario conozca un identificador de restaurante.

El mesero solo puede ver mesas, productos y pedidos de su propio restaurante. La API toma el `restaurant_id` del token autenticado; el identificador de mesa de la solicitud se valida dentro de ese tenant. Los tokens de personal expiran a las 12 horas.
