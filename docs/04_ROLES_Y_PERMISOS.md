# Roles y permisos preliminares

| Módulo | Admin plataforma | Admin restaurante | Personal | Cocina | Cliente |
|---|---|---|---|---|---|
| Gestionar restaurantes | Sí | Solo el propio | No | No | No |
| Menú y categorías | Soporte limitado/auditado | Sí | No | Solo lectura necesaria | Lectura pública |
| Mesas y QR | Soporte limitado/auditado | Sí | Lectura operativa | Lectura operativa | Solo su mesa |
| Pedidos | Métricas/soporte controlado | Sí | Sí | Preparación | Solo su sesión |
| Cuentas y pagos | Sin acceso rutinario | Sí | Según permiso | No | Consulta de su sesión |
| Trabajadores | No | Sí | No | No | No |
| Reportes | Globales agregados | Solo su restaurante | Según permiso | No | No |

Los roles son una propuesta inicial. El agente debe recomendar si conviene RBAC con permisos configurables o roles fijos en el MVP. Todo trabajador debe tener una membresía explícita a un restaurante. Nunca se debe conceder acceso solo porque el usuario conozca un identificador de restaurante.
