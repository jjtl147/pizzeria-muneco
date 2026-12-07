# Insumos, recetas y consumo semanal

Revisión del 8 de noviembre de 2026: inventario y cocina revisados por el
estudiante. Se registra esa confirmación como evidencia de revisión funcional;
no se ejecutaron nuevas pruebas ni se modificaron existencias en este turno.

Este incremento implementa la base de RF-11, RF-12 y RF-13 / HU-10 y HU-11,
y la consulta semanal de RF-16 / HU-14 de `proyecto_grado.odt`.
No cambia el documento de grado ni las casillas de los sprints.

Decisiones confirmadas por el estudiante durante la implementación:

- Calcular cantidades automáticamente mediante recetas por producto y tamaño.
- Reservar los insumos al confirmar el pedido y devolverlos si se cancela.

## Activar en Supabase

Con las migraciones 001–005 ya aplicadas, ejecutar **una sola vez**
`migrations/006_insumos_recetas.sql` desde el SQL Editor de Supabase.
No volver a ejecutar las migraciones anteriores. Esta migración se comprueba en
una base efímera durante las pruebas; no se aplica automáticamente al proyecto real.
Reiniciar Flask después de actualizar el código.

006 agrega `insumos`, `receta_insumos` y `reservas_insumos`, además de las
versiones de receta y la marca de reserva en pedidos. Conserva las filas anteriores
y no reconstruye consumos históricos. El acceso a tablas y funciones nuevas se
reserva a la clave de servidor; los endpoints comprueban ADMINISTRADOR.

## Usar desde el panel

1. **Insumos** (`/operacion/insumos`): registrar nombre, unidad, existencias y
   mínimo. Se admiten kg, g, l, ml y unidad, con hasta tres decimales.
   El stock mostrado es el disponible después de restar las reservas.
2. **Recetas** (`/operacion/recetas`): seleccionar cada producto y tamaño e indicar
   la cantidad de cada insumo necesaria para una unidad vendida. Usar la misma
   unidad registrada; no se hacen conversiones automáticas.
3. Confirmar un pedido o una venta local: PostgreSQL comprueba y reserva las
   cantidades dentro de la misma transacción que el pedido y el stock de productos.
   Un insumo inactivo o insuficiente revierte la operación completa.
4. Cancelar: se devuelve una sola vez la cantidad originalmente reservada,
   aunque la receta haya cambiado después. Al entregar, la reserva se marca
   como consumida, sin descontarla otra vez.
5. **Consumo de insumos** (`/operacion/consumo-insumos`): elegir una fecha de la
   semana. El informe cubre de lunes a domingo en America/La_Paz y separa:
   - **Consumido:** cantidades de recetas de pedidos entregados en esa semana.
   - **Reservado pendiente:** pedidos confirmados en esa semana que continúan
     sin entregar ni cancelar al momento de la consulta.

Las reservas pendientes de semanas anteriores continúan descontadas del stock;
solo aparecen en el informe de la semana en que se confirmaron. Una entrega
posterior aparece como consumo en la semana de entrega.

Los productos sin receta no descuentan ingredientes. Registrar todas las recetas
de los productos elaborados es necesario para obtener cobertura del consumo.
Los pedidos previos a 006 y los ajustes manuales de existencias no se presentan
como consumo. Este cálculo refleja cantidades de receta; no mide desperdicios
ni diferencias físicas de preparación.

## Si un pedido no descuenta ingredientes

Comprobar el código del producto en Productos y buscar ese mismo código en
Recetas. Dos registros con el mismo nombre son opciones distintas: desactivar
uno y crear otro no transfiere su receta. Cada tamaño necesita su configuración.
Si se quiere cambiar el stock de un producto existente, usar Inventario → Ajustar,
sin reemplazarlo por otro producto.

Por ejemplo, con 11 huevos y mínimo 10, una receta de 3 unidades debe dejar 8
disponibles al confirmar una pizza y generar el aviso de insumo bajo si Telegram
está habilitado. La receta tiene que pertenecer a la opción comprada. Guardarla
después de un pedido no recalcula ese pedido ni descuenta ingredientes históricos.
Para probarla se usa un pedido nuevo identificado, una vez guardada la receta.

Desactivar un producto lo retira del menú y conserva pedidos y ventas anteriores.
Puede reactivarse desde Productos → Editar; no hace falta crear otro registro.

Las unidades se conservan después del alta para no reinterpretar las recetas y
las cantidades históricas. Los cambios de existencias usan una versión: una
reserva, devolución o edición concurrente obliga a recargar antes de guardar.

## Verificación

Desde la raíz:

```bash
cd backend
venv/bin/python -m unittest discover -s tests -v
cd ..
node backend/tests/e2e/sql_check.mjs
backend/venv/bin/python backend/tests/e2e/run.py
pnpm --dir frontend build
pnpm --dir frontend lint
```

Las herramientas del runner de navegador y SQL se preparan como indica
`backend/README.md`. Las pruebas usan datos ficticios y una base aislada.
`tests/insumos_recetas.sql` solo se ejecuta en una base de pruebas.

La recepción de consultas por Telegram y el adaptador de GroqCloud están preparados
en el incremento siguiente; su activación y validación reales requieren las cuentas
y credenciales del estudiante. Consultar `ASISTENTE_TELEGRAM.md`.

## Pizzas especiales

La migración 014 hace que una pizza especial use automáticamente la mitad o un
cuarto de la receta completa de cada sabor elegido. No se configura receta
propia para la especial ni se marcan ingredientes en los sabores. Ver
[PIZZA_ESPECIAL.md](PIZZA_ESPECIAL.md).

## Proveedor principal (migración 008)

Después de aplicar 008, registrar proveedores en el panel y seleccionarlos al
crear o editar insumos. El vínculo es opcional y puede retirarse. Solo se pueden
asignar proveedores activos; desactivar un proveedor conserva las asignaciones
existentes. Editar un insumo sin enviar `proveedor_id` mantiene su proveedor.
