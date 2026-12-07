# Backend de Pizzería Muñeco

Último ajuste: pizzas combinadas calculadas a partir de las recetas completas de
los sabores elegidos. En una base actualizada hasta 013, aplicar únicamente
`migrations/014_combinadas_recetas_automaticas.sql`. Conserva ventas, pedidos y
catálogo existentes. Para revisar las catorce migraciones, copiar completo
[`diagnosticos/verificar_migraciones.sql`](diagnosticos/verificar_migraciones.sql)
en Supabase → SQL Editor y ejecutar con el rol postgres. Devuelve una fila por
migración, con estado, comprobaciones y cambios pendientes. Solo consulta datos
de estructura y configuración del bucket. Infiere los cambios presentes; no es
un historial de ejecución ni una auditoría completa de permisos. Si marca REVISAR,
revisar los elementos indicados antes de repetir una migración parcialmente aplicada.
Ver [cambios, pruebas y activación](../CIERRE_SISTEMA.md). En una base existente
actualizada hasta 009, aplicar únicamente `migrations/010_observaciones_pedido.sql`.

## Instalación en una base existente

1. Reactivar el proyecto Supabase si está pausado.
2. Si faltan, aplicar 001 y 002, una vez y en orden. No repetirlas.
3. Aplicar `migrations/003_supabase_auth.sql` y `migrations/004_imagenes_storage.sql`.
   Después aplicar `migrations/005_eliminar_rol_heredado.sql` para retirar `rol`.
4. Configurar Auth, redirecciones y correo siguiendo
   [SUPABASE_ACTIVACION.md](../SUPABASE_ACTIVACION.md).
5. Configurar `.env` desde `.env.example`: URL, clave secreta del servidor y
   `FRONTEND_URL`. No se necesita `JWT_SECRET_KEY` ni claves en React.
6. Iniciar desde `backend/`: `venv/bin/python app.py`. Volver a iniciar sesión.
7. Si no existe administrador, ejecutar `venv/bin/python seed_admin.py`.
   Si ya existe uno, asignar roles desde el panel de usuarios.
8. Comprobar tamaños e inventario. Los pedidos antiguos con
   `stock_descontado=NULL` requieren conciliación antes de cancelarlos.

Para el inventario de insumos y las recetas, aplicar después
`migrations/006_insumos_recetas.sql` una vez. Consultar [INSUMOS.md](INSUMOS.md)
para el alcance, las decisiones confirmadas y el uso del reporte semanal.

En una base nueva ejecutar `schema.sql` y después las migraciones 001–013 en orden.
No se han ejecutado 003 ni 004 automáticamente en tu proyecto real.

Supabase Auth gestiona credenciales, verificación de correo y sesiones. Flask
valida el access token con Auth y consulta `usuarios.roles` por `auth_user_id` en
cada solicitud. Los roles del JWT o de `user_metadata` no conceden permisos.
Las cuentas heredadas se importan al primer login correcto, conservando ID,
roles y pedidos; el hash local se elimina. La guía explica los límites de correo,
recuperación de cuentas aún no migradas y revocación de sesiones.

Las tablas operativas mantienen RLS y acceso reservado a Flask con su clave
secreta. La migración 005 elimina `usuarios.rol`; `usuarios.roles` conserva
los permisos vigentes. Hasta aplicar 005, `rol` sigue siendo un dato heredado.
Supabase Storage guarda fotos públicas en el bucket `productos`; la ruta
`POST /api/productos/imagen` solo admite ADMINISTRADOR y archivos JPEG/PNG/WebP
hasta 5 MB. La interfaz conserva también la opción de URL de imagen.

## Roles, pedidos y ventas

### Limpieza del esquema

`005_eliminar_rol_heredado.sql` elimina únicamente `usuarios.rol`, con una
transacción, validación de `roles` y sin CASCADE. Si una dependencia externa
impide borrarlo o no se consigue el bloqueo en cinco segundos, se cancela
la operación; no elimina dependencias ni modifica cuentas. La consulta final
debe devolver `rol_antiguo_existe=false` y `roles_vigentes_existen=true`.

Las ocho tablas de la aplicación siguen teniendo uso:

| Tabla | Función vigente |
|---|---|
| `usuarios` | Perfiles, roles y vínculo con Auth; referencias del historial |
| `categorias` | Organización y administración del catálogo |
| `productos` | Opciones vendibles con tamaño y precio propios |
| `inventario` | Stock actual y alertas por producto |
| `pedidos` | Compra, entrega y control de cancelación |
| `detalle_pedidos` | Cantidades y precio/nombre/tamaño históricos |
| `ventas` | Cobros y reportes de ventas |
| `historial_estados` | Registro de cambios de estado del pedido |

`password_hash` sigue siendo necesario para importar cuentas heredadas: no
retirarlo hasta migrarlas todas y reemplazar la lógica de transición de Auth.
`stock_descontado` evita devoluciones incorrectas al cancelar. Los precios,
nombres y tamaños del detalle conservan el historial aunque cambie el catálogo.
No son duplicados descartables. Los esquemas internos `auth` y `storage` son
gestionados por Supabase y no forman parte de esta limpieza.

`schema.sql` y 001–004 conservan su historial de evolución; para crear una base
limpia se ejecuta la cadena completa hasta 005, sin editar ni repetir migraciones
anteriores sobre una base existente. Las funciones que restan la clave JSON
`rol` de sus respuestas siguen siendo compatibles aunque el campo ya no exista.

### Operación

El registro público siempre asigna CLIENTE, aunque la solicitud incluya otros
roles. Cada solicitud protegida vuelve a leer los permisos de la cuenta.
El administrador asigna roles; una cuenta puede combinar los tres.
VENDEDOR gestiona pedidos y ventas, sin acceso a inventario, usuarios o reportes.

### Búsqueda y consultas por fechas

El panel de usuarios permite buscar por correo completo o parte de él, sin
distinguir mayúsculas/minúsculas. `GET /api/usuarios?email=ejemplo&pagina=1`
filtra en PostgreSQL antes de paginar; sin `email` conserva el listado normal.
Se rechazan comodines y espacios; `_` se busca como carácter literal.

El historial de ventas y los reportes empiezan sin resultados ni solicitudes de
datos. Se deben elegir **Desde**, **Hasta** y pulsar **Consultar**. Limpiar fechas
oculta los resultados. El backend también exige ambas fechas, por ejemplo:

```text
GET /api/ventas?desde=2026-10-01&hasta=2026-10-15&pagina=1
GET /api/reportes/ventas?desde=2026-10-01&hasta=2026-10-15
```

Las fechas incluyen ambos días completos en America/La_Paz y admiten hasta 366
días. El historial mantiene páginas de 50 ventas. VENDEDOR solo consulta ventas
registradas por su propia cuenta, incluso con filtros; ADMINISTRADOR consulta
las de todos en el periodo. Un vendedor no puede consultar reportes, administrar
productos/categorías, modificar stock, asignar roles ni usar el asistente.
Una cuenta que tenga ADMINISTRADOR conserva esos permisos aunque también tenga
VENDEDOR. Los pedidos operativos y el catálogo conservan su carga automática.
Las herramientas del asistente permiten seleccionar fechas explícitas para ventas
y una semana de lunes a domingo para consumo de insumos.

Estos filtros no requieren cambios de esquema ni una migración SQL nueva.

Un tamaño es una opción vendible con ID, precio e inventario propios. El catálogo
agrupa opciones por nombre y categoría. El detalle del pedido conserva el nombre,
el tamaño y el precio al comprar, aunque el producto cambie posteriormente.

El flujo normal es PENDIENTE → EN_PREPARACION → EN_CAMINO → ENTREGADO.
Se puede cancelar antes de ENTREGADO; la transacción devuelve stock una sola vez.
Pedidos terminales no se reabren. Los cobros se registran sobre pedidos ENTREGADOS
con método EFECTIVO o QR, sin procesar pagos bancarios.
La venta en local hace pedido, descuento de stock y cobro en una sola transacción.
Los reportes agregan ventas cobradas. El consumo refleja productos de pedidos no
cancelados, no ingredientes. Los límites de fechas usan America/La_Paz.
La migración 013 añade el ranking completo de productos activos, incluidos los
que registraron cero ventas. El panel permite comparar dos períodos de igual
duración y consultar pagos, días de la semana y meses de un año.

## Integraciones opcionales

Permanecen desactivadas hasta configurarlas en `.env`.

- Telegram: crear bot con BotFather, obtener su token y el ID del chat receptor.
  Configurar `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `TELEGRAM_ENABLED=1`.
  Se notifican pedidos nuevos y stock bajo. Un fallo del envío no revierte una
  compra ya confirmada. Los envíos son de mejor esfuerzo, sin cola de reintentos.
- Asistente: GroqCloud por HTTP con `httpx`. Configurar `GROQ_API_KEY`,
  `GROQ_MODEL` y `ASSISTANT_ENABLED=1`. Solo ADMINISTRADOR puede usarlo.
  Las herramientas leen catálogo, inventario de productos e insumos, ventas por
  fechas y consumo semanal; no modifican registros ni aceptan SQL del modelo.
  Los resultados se paginan en veinte filas y se indica si hay más registros.
- Consultas Telegram: vincular el chat privado del propietario con su perfil
  ADMINISTRADOR mediante `TELEGRAM_CHAT_ID` y `TELEGRAM_ADMIN_ID`. Ejecutar
  `venv/bin/python telegram_bot.py` en otra terminal. No necesita una URL pública
  para pruebas locales. La configuración completa y la aceptación están en
  [ASISTENTE_TELEGRAM.md](ASISTENTE_TELEGRAM.md).

No se enviaron notificaciones ni se consumió la API del LLM durante las pruebas.

## Pruebas

Diagnóstico previo de solo lectura sobre el Supabase configurado:
`venv/bin/python verificar_supabase.py` desde `backend/`.
Comprueba acceso a las tablas y columnas requeridas, cuenta usuarios por rol y
lista hasta 50 IDs de pedidos no terminales cuyo stock sigue sin conciliar.
También comprueba la ausencia de la columna heredada `rol` y consulta la
configuración del bucket `productos`, sin descargar perfiles ni imágenes.
No muestra claves ni datos personales y no modifica registros. Un resultado
correcto no sustituye la aceptación de compra, cobro y permisos en el navegador.

Desde `backend/`: `venv/bin/python -m unittest discover -s tests -v`.
Las pruebas Python simulan Supabase y servicios externos. Los scripts
`tests/operaciones_atomicas.sql` y `tests/roles_operacion.sql` se ejecutan en una
base de pruebas, después de las migraciones. Revierten sus datos al terminar,
aunque las secuencias pueden avanzar.

Prueba aislada de navegador con Flask real y PostgreSQL PGlite:

```bash
# Desde la raíz del repositorio. Herramientas solo de prueba, fuera del proyecto.
mkdir -p /tmp/muneco-verificacion
pnpm --dir /tmp/muneco-verificacion add @electric-sql/pglite @playwright/test --store-dir /tmp/muneco-pnpm-store
node backend/tests/e2e/sql_check.mjs
backend/venv/bin/python backend/tests/e2e/run.py
```

Requiere Chrome en `/usr/bin/google-chrome`; se puede adaptar la ruta en
`frontend/tests/playwright.config.cjs`. Los servidores de prueba usan los puertos
54329, 5059 y 5179, credenciales ficticias y una base efímera. Se detienen al terminar.
Los logs y trazas quedan en `/tmp/muneco-e2e`.
Esta prueba comprueba React → Axios → Flask → PostgreSQL mediante un adaptador
local de prueba. Incluye migración al primer login, renovación y recuperación
con Auth simulado. No comprueba PostgREST, envío de correo ni Storage real.
`tests/supabase_auth.sql` prueba el trigger en un esquema Auth aislado; no debe
ejecutarse en producción. El runner aplica las migraciones hasta 013 y vuelve
a probar la autorización y vinculación de Auth sin la columna heredada. La
prueba SQL compara los datos antes/después de limpiar para detectar pérdidas.
Cada recorrido de navegador reinicia únicamente su base de pruebas; los resultados
no dependen del orden de archivos. Las rutas de reinicio e imágenes simuladas se
definen solo en `tests/e2e/server.py`, no en `app.py`.

### Concurrencia con PostgreSQL independiente

Desde la raíz del proyecto, con los binarios de PostgreSQL disponibles:

```bash
python3 backend/tests/concurrencia.py --pg-bin /usr/lib/postgresql/16/bin
```

El runner crea un clúster temporal, aplica el esquema y las migraciones 001–005,
y prueba con dos conexiones independientes usando `service_role`. Observa en
`pg_stat_activity` que la segunda operación espera un bloqueo antes de confirmar
o revertir la primera. Comprueba cuatro casos: compra de la última unidad,
compra después de un rollback, cancelación simultánea y cobro duplicado. Verifica
stock, pedidos/detalles, historial y ventas resultantes.

No carga `.env`, no acepta una URL de conexión y no utiliza Supabase. Solo abre
un socket Unix privado; detiene y elimina el clúster al finalizar. Ejecutarlo
como usuario normal. Si se usan paquetes extraídos en una carpeta temporal,
se pueden indicar `--pg-lib` (bibliotecas) y `--pg-share` (directorio con
`postgres.bki`). No requiere dependencias Python adicionales.

Los cuatro escenarios pasaron el 19 de octubre de 2026 en PostgreSQL 16.15.
Esto verifica las funciones SQL con sesiones concurrentes, pero no mide carga
HTTP ni latencia del despliegue. Los servicios externos y el correo siguen
requiriendo configuración y aceptación en el entorno real.

Referencias: [bloqueos PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html),
[claves Supabase](https://supabase.com/docs/guides/getting-started/api-keys),
[Telegram Bot API](https://core.telegram.org/bots/api#sendmessage),
[Groq: herramientas de lectura](https://console.groq.com/docs/tool-use/local-tool-calling).

### Pizzas especiales configurables

Aplicar la migración `007_pizza_especial.sql` después de 006. El administrador
configura sabores, cantidades y precios por tamaño; el cliente combina mitades o
cuartos. Después de 013, aplicar `014_combinadas_recetas_automaticas.sql` para
calcular el consumo a partir de las recetas completas de los sabores, sin receta
propia de la especial. Ver [configuración y recetas](PIZZA_ESPECIAL.md).

## Proveedores

Aplicar `migrations/008_proveedores.sql` después de 007. En el panel, **Proveedores**
permite registrar contactos, editar y desactivar sin borrar relaciones existentes.
En **Insumos** se elige un proveedor principal opcional. La lista del selector tiene
paginación; conserva la selección al cambiar de página.

`GET /api/proveedores`, `POST /api/proveedores` y `PUT /api/proveedores/{id}` requieren
ADMINISTRADOR. El backend obtiene el responsable de la sesión; la función SQL
verifica el rol y la versión para evitar sobrescribir cambios concurrentes. El
campo `proveedor_id` de insumos acepta un ID entero o NULL; omitirlo al editar
conserva el vínculo anterior. No se agregan módulos de compras o pagos a proveedores.
Las tablas tienen RLS y acceso restringido a `service_role` a través del backend.

Validación local: `node backend/tests/e2e/sql_check.mjs` desde la raíz, con PGlite
en `TEST_TOOLS_PATH` (por defecto `/tmp/muneco-verificacion`), y
`venv/bin/python -m unittest discover -s tests` desde backend.

## Notas de venta

Aplicar `migrations/009_notas_venta.sql` después de 008. En Ventas, seleccionar
**Generar nota de venta** junto a una venta consultada o **Generar nota de la última
venta** después de registrar una venta en local. El documento muestra número,
fecha, operador, productos, cantidades, precios, método de pago y total. Se puede
imprimir o guardar PDF mediante el diálogo de impresión del navegador.

`POST /api/ventas/{id}/nota` obtiene el actor de la sesión y llama a
`generar_nota_venta`. ADMINISTRADOR puede emitir para cualquier venta; VENDEDOR
solo para sus ventas. La primera emisión guarda una instantánea inmutable; las
solicitudes posteriores recuperan la misma nota y número. Una nota por venta,
sin registrar un nuevo cobro ni modificar existencias. La migración no emite notas
para ventas anteriores automáticamente. Pruebas SQL en `tests/notas_venta.sql`.


## Cupones de descuento

Aplicar `migrations/012_cupones.sql` después de 011 en el SQL Editor de Supabase
y reiniciar Flask. En una instalación publicada también reconstruir el frontend.
En **Panel operativo → Cupones**, el administrador crea un código (manual o
con «Generar código»), indica un porcentaje entre 1 y 99 y activa o desactiva la
promoción. Puede editar el porcentaje; el código permanece fijo.

El cliente aplica el código en el carrito antes de confirmar. Se permite un
cupón por pedido web, sin acumulación, sin vencimiento automático ni límite de
usos: puede reutilizarse hasta que el administrador lo desactive. Las ventas
directas del mostrador conservan su flujo habitual.

La vista previa es estimada. PostgreSQL vuelve a validar el cupón, calcula el
descuento sobre los precios vigentes y guarda pedido, existencias y observaciones
en una transacción. El pedido conserva código, porcentaje e importe descontado;
los cambios posteriores del cupón no alteran compras ni notas emitidas. Los
cobros e ingresos usan el total descontado; el desglose por producto del reporte
y su CSV identifican los importes antes de descuentos.

Verificación aislada: `tests/test_cupones.py`, `tests/cupones.sql` (incluida en
`tests/e2e/sql_check.mjs`) y `frontend/tests/cupones.spec.cjs` mediante el runner E2E.
