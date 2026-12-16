# Reglas de negocio y decisiones pendientes

## Confirmadas como intención del producto
- Cada restaurante administra su propio menú, mesas, empleados y reportes.
- Cada mesa tiene un QR que permite reconocerla.
- El cliente puede realizar pedidos y consultar su consumo.
- El personal gestiona pedidos y cuentas.
- El mesero puede seleccionar una mesa activa y crear un pedido manual que entra a la cola de cocina.
- El administrador consulta ventas y administra el restaurante.
- Los datos de restaurantes distintos deben permanecer separados.

## Reglas recomendadas
- Una mesa tendrá como máximo una sesión activa en el MVP.
- Cada pedido pertenece a una sesión de mesa.
- Cada pedido conserva su modalidad (`dine_in` o `takeaway`) en el registro del pedido.
- La mesa seleccionada por el mesero reutiliza su sesión abierta o abre una sesión nueva si está libre.
- Todos los pedidos no cancelados de una sesión se suman para formar el total de una sola cuenta; nuevos pedidos refrescan también una cuenta ya abierta.
- Una sesión cerrada no acepta pedidos nuevos.
- El cierre de cuenta libera la mesa.
- Guardar snapshots de producto, precio y descripción en los artículos del pedido.
- Registrar quién cambió el estado de un pedido o cuenta.
- Los pagos deben tener una clave de idempotencia o control equivalente.
- No almacenar números completos de tarjetas ni CVV.
- Registrar anulaciones y reembolsos, sin borrar el historial financiero.

## Decisiones pendientes
- ¿Se permite dividir una cuenta entre varias personas?
- ¿Se permite pagar parcialmente?
- ¿Se aceptan propinas?
- ¿Se aplican impuestos incluidos o desglosados?
- ¿Habrá descuentos y cupones?
- ¿El cliente puede cancelar un pedido o solo solicitar cancelación?
- ¿Se aceptarán pedidos sin aprobación del mesero?
- ¿El pago será únicamente en caja/terminal presencial o habrá pago en línea?
- ¿Se requiere impresión de comandas?
- ¿Se necesita inventario?
- ¿Se requiere facturación electrónica?
- ¿Qué métodos de pago se registrarán?
- ¿Qué moneda y zona horaria usará cada restaurante?

## Reportes
Distinguir:
- Venta registrada: importe de pedidos confirmados según la política que se defina.
- Cobro: dinero efectivamente recibido.
- Reembolso: dinero devuelto.
- Venta neta: cálculo definido con descuentos, devoluciones e impuestos.
- Costo: costo de ingredientes/productos, si se captura.
- Utilidad estimada: ingreso neto menos costos definidos.
No mostrar utilidad real si el sistema no cuenta con datos de costos suficientes.
