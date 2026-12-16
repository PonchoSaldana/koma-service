# Requerimientos funcionales iniciales

## Cliente
- Abrir menú al escanear QR.
- Ver categorías y productos disponibles.
- Ver foto, nombre, descripción y precio.
- Buscar productos.
- Agregar/quitar productos y modificar cantidades.
- Añadir observaciones al pedido.
- Elegir la modalidad del pedido: comer aquí o para llevar.
- Confirmar pedido y recibir folio/confirmación.
- Ver estado de sus pedidos.
- Ver consumo de la sesión y solicitar la cuenta.
- No requiere registro obligatorio en el MVP.

## Personal del restaurante
- Iniciar sesión.
- Ver pedidos del restaurante al que pertenece.
- Identificar mesa y hora.
- Consultar las mesas activas registradas para su restaurante y seleccionar una mesa para capturar un pedido desde el panel de mesero.
- Enviar el pedido capturado por el mesero directamente a la cola de cocina; si la mesa no tiene sesión abierta, el servidor abre una asociada a esa mesa.
- Marcar cada pedido de sala como comer aquí o para llevar.
- Aceptar y actualizar pedidos según permisos.
- Ver cuentas y solicitudes de cuenta.
- Registrar pagos presenciales y método de pago.
- Consultar estado de mesas y sesiones.

## Cocina
- Ver cola de preparación.
- Recibir pedidos QR y pedidos capturados por mesero en la misma cola, con aceptación de pedidos nuevos antes de iniciar preparación.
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

## Reglas de sesión, cuenta y autenticación vigentes
- Todos los pedidos activos de una misma sesión de mesa se consolidan en una única cuenta; cada pedido nuevo actualiza el saldo y los conceptos de esa cuenta.
- El personal de restaurante (mesero, cocina, admin y propietario) mantiene su sesión autenticada hasta 12 horas. El token de cliente QR conserva su propio ciclo de vida independiente.
