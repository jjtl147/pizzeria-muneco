# Pizza especial por tamaño y sabores

## Activación

Aplicar `migrations/007_pizza_especial.sql` en el editor SQL de Supabase después de
las migraciones 001–006, y actualizar/reiniciar el backend y el frontend. La
migración no activa especiales ni modifica las recetas o reservas existentes.

1. En Productos, crear los sabores normales con su tamaño, precio y receta.
2. Crear un producto «Pizza especial» por cada tamaño, con precio y stock propios.
3. En Recetas, configurar la receta de esa especial con la base completa que
   llevará una pizza de ese tamaño: masa, salsa, queso común, etc.
4. En la receta de cada sabor, marcar **Base común del sabor** para los ingredientes
   que ya incluye la receta base de la especial. Una pizza normal sigue utilizando
   todos sus ingredientes. Para una especial, solo se toman los ingredientes sin
   esa marca, divididos entre el número de sabores elegidos.
5. En Productos → Configurar especial, habilitar la combinación, seleccionar dos
   y/o cuatro sabores por pizza, marcar los sabores permitidos y guardar.
   Cada sabor debe estar activo, tener el mismo tamaño y no ser otra especial.
   El nombre del tamaño se compara ignorando mayúsculas y espacios exteriores.
6. Elegir una regla de precio:
   - **FIJO**: precio registrado en el producto especial de ese tamaño.
   - **PROMEDIO**: promedio de los precios completos de los sabores elegidos,
     redondeado a dos decimales.
   - **MAYOR**: precio completo del sabor más caro de la selección.
   En promedio y mayor no se suma el precio del producto especial.

Un tamaño nuevo requiere su propia receta y configuración de sabores. No se
habilitan ingredientes ni precios de ejemplo automáticamente.

## Compra y operación

El cliente elige un tamaño y dos o cuatro sabores distintos, según lo habilitado.
Dos sabores corresponden a mitades; cuatro, a cuartos. El carrito conserva cada
combinación por separado. Los pedidos, el historial y la pantalla de cocina
muestran los sabores y sus porciones. La venta en local también admite especiales.

La base se descuenta una vez por pizza y cada sabor aporta su fracción de receta.
Ejemplo: dos especiales con mitad pepperoni (0.150 kg por pizza completa) reservan
0.150 kg de pepperoni en total. Si cada especial usa 0.500 kg de masa, reservan
1.000 kg de masa, sin sumar la masa de la receta normal de pepperoni marcada como
base común. Las necesidades del pedido se suman por insumo y se redondean hacia
arriba a 0.001 de su unidad, la precisión del inventario.

Se descuenta stock de producto de la especial; los sabores no representan pizzas
enteras adicionales y no descuentan stock de producto. Sus ingredientes sí se
reservan. Una receta base vacía, un sabor sin ingredientes adicionales o insumos
insuficientes impiden confirmar y revierten toda la operación.

PostgreSQL valida las opciones y calcula el precio con datos vigentes, sin aceptar
precios ni recetas enviados por el cliente. Si el dueño modifica precios después
de añadir al carrito, al confirmar se aplica el precio vigente. Se conserva la
composición y la receta aplicada; cancelar devuelve lo realmente reservado aunque
las recetas cambien. Los pedidos anteriores conservan su funcionamiento.

## Verificación local

Desde `backend`: `venv/bin/python -m unittest discover -s tests`.
Desde la raíz: `node backend/tests/e2e/sql_check.mjs` (PGlite en
`TEST_TOOLS_PATH`, por defecto `/tmp/muneco-verificacion`).
Prueba de navegador: `TEST_TOOLS_PATH=/tmp/muneco-verificacion
backend/venv/bin/python backend/tests/e2e/run.py especial.spec.cjs`.
