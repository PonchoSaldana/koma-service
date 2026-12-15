# Requerimientos funcionales iniciales

## Cliente
- Abrir menú al escanear QR.
- Ver categorías y productos disponibles.
- Ver foto, nombre, descripción y precio.
- Buscar productos.
- Agregar/quitar productos y modificar cantidades.
- Añadir observaciones al pedido.
- Confirmar pedido y recibir folio/confirmación.
- Ver estado de sus pedidos.
- Ver consumo de la sesión y solicitar la cuenta.
- No requiere registro obligatorio en el MVP.

## Personal del restaurante
- Iniciar sesión.
- Ver pedidos del restaurante al que pertenece.
- Identificar mesa y hora.
- Aceptar y actualizar pedidos según permisos.
- Ver cuentas y solicitudes de cuenta.
- Registrar pagos presenciales y método de pago.
- Consultar estado de mesas y sesiones.

## Cocina
- Ver cola de preparación.
- Consultar productos, cantidades y notas.
- Cambiar estado a en preparación/listo.
- Filtrar por estado y antigüedad.

## Administrador del restaurante
- Configurar perfil, nombre, logo, dirección, moneda y zona horaria.
- Administrar categorías y productos.
- Subir imágenes.
- Marcar productos disponibles/no disponibles.
- Administrar mesas y QR.
- Administrar trabajadores y permisos.
- Consultar pedidos, pagos, sesiones e informes.
- Descargar QR para imprimir.

## Administrador de plataforma
- Administrar restaurantes y estado de sus cuentas.
- Consultar métricas globales limitadas y auditadas.
- Gestionar planes cuando se defina el modelo de suscripción.
- No debe acceder indiscriminadamente a datos sensibles del restaurante.

## Requerimientos no funcionales
- Diseño responsive y accesible.
- Seguridad y autorización en servidor.
- Aislamiento multi-tenant.
- Trazabilidad de cambios importantes.
- Rendimiento adecuado para múltiples pedidos concurrentes.
- Disponibilidad y recuperación documentadas.
- Copias de seguridad probadas.
