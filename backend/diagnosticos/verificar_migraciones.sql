-- Ejecutar completo en Supabase > SQL Editor. Solo consulta; no modifica datos.
-- Infiere el estado por los cambios presentes, no por un historial de ejecución.
-- Las funciones reemplazadas se comprueban con los cambios compatibles vigentes.
-- Ejecutar con el rol postgres del SQL Editor, que puede consultar storage.buckets.
WITH requisitos(migracion, descripcion, tipo, objeto, detalle) AS (
    VALUES
    ('001', 'Producto e inventario atómicos', 'funcion', 'public.crear_producto_con_inventario(jsonb,integer)', ''),
    ('001', 'Creación atómica del pedido', 'funcion', 'public.crear_pedido_atomico(integer,text,text,text,jsonb)', ''),
    ('002', 'Roles combinables', 'columna', 'usuarios', 'roles'),
    ('002', 'Restricción de roles', 'restriccion', 'usuarios', 'usuarios_roles_validos'),
    ('002', 'Tamaño del producto', 'columna', 'productos', 'tamano'),
    ('002', 'Marca de stock', 'columna', 'pedidos', 'stock_descontado'),
    ('002', 'Nombre histórico del producto', 'columna', 'detalle_pedidos', 'nombre_producto'),
    ('002', 'Tamaño histórico', 'columna', 'detalle_pedidos', 'tamano'),
    ('002', 'Tabla de ventas', 'tabla', 'public.ventas', ''),
    ('002', 'Historial de estados', 'tabla', 'public.historial_estados', ''),
    ('002', 'Captura del detalle', 'trigger', 'public.detalle_pedidos', 'detalle_snapshot'),
    ('002', 'Cambio de roles', 'funcion', 'public.cambiar_roles(integer,integer,text[])', ''),
    ('002', 'Cambio de estado', 'funcion', 'public.cambiar_estado_pedido(integer,integer,text)', ''),
    ('002', 'Registro de cobro', 'funcion', 'public.registrar_venta(integer,integer,text)', ''),
    ('002', 'Venta local', 'funcion', 'public.venta_directa(integer,jsonb,text)', ''),
    ('002', 'Ajuste de inventario', 'funcion', 'public.ajustar_inventario(integer,integer,integer,integer)', ''),
    ('002', 'Reporte de ventas', 'funcion', 'public.reporte_ventas(timestamp with time zone,timestamp with time zone)', ''),
    ('002', 'RLS de usuarios', 'rls', 'public.usuarios', ''),
    ('002', 'RLS de ventas', 'rls', 'public.ventas', ''),
    ('003', 'Vinculación con Auth', 'columna', 'usuarios', 'auth_user_id'),
    ('003', 'Hash heredado admite NULL', 'nullable', 'usuarios', 'password_hash'),
    ('003', 'Índice de correo normalizado', 'tabla', 'public.usuarios_email_normalizado', ''),
    ('003', 'Creación de perfil Auth', 'funcion', 'public.crear_perfil_auth()', ''),
    ('003', 'Trigger de registro Auth', 'trigger', 'auth.users', 'crear_perfil_tras_registro'),
    ('003', 'Referencia a Auth', 'restriccion', 'usuarios', 'usuarios_auth_user_id_fkey'),
    ('004', 'Bucket público, límite y formatos', 'bucket', 'productos', ''),
    ('005', 'Usuarios existentes', 'tabla', 'public.usuarios', ''),
    ('005', 'Roles vigentes conservados', 'columna', 'usuarios', 'roles'),
    ('005', 'Columna rol antiguo eliminada', 'sin_columna', 'usuarios', 'rol'),
    ('006', 'Tabla de insumos con RLS', 'rls', 'public.insumos', ''),
    ('006', 'Tabla de recetas con RLS', 'rls', 'public.receta_insumos', ''),
    ('006', 'Tabla de reservas con RLS', 'rls', 'public.reservas_insumos', ''),
    ('006', 'Versión de receta', 'columna', 'productos', 'receta_version'),
    ('006', 'Marca de reserva', 'columna', 'pedidos', 'insumos_reservados'),
    ('006', 'Gestión de insumos', 'funcion', 'public.guardar_insumo(integer,integer,jsonb,integer)', ''),
    ('006', 'Gestión de recetas', 'funcion', 'public.guardar_receta(integer,integer,integer,jsonb)', ''),
    ('006', 'Reserva automática', 'funcion', 'public.reservar_insumos_pedido()', ''),
    ('006', 'Trigger de reservas', 'trigger', 'public.pedidos', 'pedido_reserva_insumos'),
    ('006', 'Consumo de insumos', 'funcion', 'public.reporte_consumo_insumos(timestamp with time zone,timestamp with time zone)', ''),
    ('007', 'Configuración especial', 'columna', 'productos', 'especial'),
    ('007', 'Ingredientes base', 'columna', 'receta_insumos', 'es_base'),
    ('007', 'Sabores elegidos', 'columna', 'detalle_pedidos', 'sabores'),
    ('007', 'Receta histórica especial', 'columna', 'detalle_pedidos', 'receta_especial'),
    ('007', 'Configurar combinación', 'funcion', 'public.configurar_pizza_especial(integer,integer,jsonb)', ''),
    ('007', 'Recetas actualizadas para bases', 'cuerpo', 'public.guardar_receta(integer,integer,integer,jsonb)', 'es_base'),
    ('007', 'Reservas actualizadas para combinaciones', 'cuerpo', 'public.reservar_insumos_pedido()', 'receta_especial'),
    ('007', 'Pedido actualizado para sabores', 'cuerpo', 'public.crear_pedido_atomico(integer,text,text,text,jsonb)', 'receta_especial'),
    ('008', 'Proveedores con RLS', 'rls', 'public.proveedores', ''),
    ('008', 'Proveedor del insumo', 'columna', 'insumos', 'proveedor_id'),
    ('008', 'Referencia al proveedor', 'restriccion', 'insumos', 'insumos_proveedor_id_fkey'),
    ('008', 'Gestión de proveedores', 'funcion', 'public.guardar_proveedor(integer,integer,jsonb,integer)', ''),
    ('008', 'Insumos actualizados para proveedor', 'cuerpo', 'public.guardar_insumo(integer,integer,jsonb,integer)', 'proveedor_id'),
    ('009', 'Notas de venta con RLS', 'rls', 'public.notas_venta', ''),
    ('009', 'Una nota por venta', 'restriccion', 'notas_venta', 'notas_venta_venta_id_key'),
    ('009', 'Generación de nota', 'funcion', 'public.generar_nota_venta(integer,integer)', ''),
    ('010', 'Observaciones del pedido', 'columna', 'pedidos', 'observaciones'),
    ('010', 'Límite de observaciones', 'restriccion', 'pedidos', 'pedidos_observaciones_check'),
    ('010', 'Pedido con observaciones', 'funcion', 'public.crear_pedido_con_observaciones(integer,text,text,text,jsonb,text)', ''),
    ('011', 'Validador de pago', 'funcion', 'public.validar_metodo_pago_pedido()', ''),
    ('011', 'Trigger de pago habilitado', 'trigger', 'public.pedidos', 'pedidos_metodo_pago_valido'),
    ('011', 'Ventas admiten únicamente efectivo y QR', 'metodos', 'ventas', 'ventas_metodo_pago_check'),
    ('011', 'Cobro actualizado para dos métodos', 'pago_funcion', 'public.registrar_venta(integer,integer,text)', ''),
    ('012', 'Cupones con RLS', 'rls', 'public.cupones', ''),
    ('012', 'Gestión de cupones', 'funcion', 'public.guardar_cupon(integer,integer,text,integer,boolean,integer)', ''),
    ('012', 'Pedido con cupón', 'funcion', 'public.crear_pedido_con_cupon(integer,text,text,text,jsonb,text,text)', ''),
    ('012', 'Descuento histórico', 'columna', 'pedidos', 'descuento'),
    ('012', 'Código histórico', 'columna', 'pedidos', 'cupon_codigo'),
    ('012', 'Porcentaje histórico', 'columna', 'pedidos', 'cupon_porcentaje'),
    ('012', 'Integridad del cupón en pedido', 'restriccion', 'pedidos', 'pedidos_cupon_consistente'),
    ('012', 'Nota incluye descuento', 'cuerpo', 'public.generar_nota_venta(integer,integer)', 'cupon_codigo'),
    ('013', 'Productos activos sin ventas en reporte', 'cuerpo', 'public.reporte_ventas(timestamp with time zone,timestamp with time zone)', 'ranking_productos'),
    ('014', 'Combinadas usan las recetas completas de los sabores', 'cuerpo', 'public.crear_pedido_atomico(integer,text,text,text,jsonb)', 'sum(cantidad)/v_n')
), comprobaciones AS (
    SELECT r.*, COALESCE(CASE tipo
        WHEN 'tabla' THEN to_regclass(objeto) IS NOT NULL
        WHEN 'funcion' THEN to_regprocedure(objeto) IS NOT NULL
        WHEN 'columna' THEN EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema='public' AND table_name=objeto AND column_name=detalle)
        WHEN 'sin_columna' THEN NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema='public' AND table_name=objeto AND column_name=detalle)
        WHEN 'nullable' THEN EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema='public' AND table_name=objeto AND column_name=detalle AND is_nullable='YES')
        WHEN 'restriccion' THEN EXISTS (
            SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.'||objeto) AND conname=detalle)
        WHEN 'trigger' THEN EXISTS (
            SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass(objeto) AND tgname=detalle
                AND NOT tgisinternal AND tgenabled IN ('O','A'))
        WHEN 'rls' THEN EXISTS (
            SELECT 1 FROM pg_class WHERE oid=to_regclass(objeto) AND relrowsecurity)
        WHEN 'cuerpo' THEN EXISTS (
            SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(objeto) AND position(detalle IN prosrc)>0)
        WHEN 'bucket' THEN EXISTS (
            SELECT 1 FROM storage.buckets WHERE id=objeto AND public
                AND file_size_limit=5242880 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[])
        WHEN 'metodos' THEN EXISTS (
            SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass('public.'||objeto)
                AND c.conname=detalle AND c.contype='c'
                AND (SELECT array_agg(m[1] ORDER BY m[1])
                     FROM regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m)=ARRAY['EFECTIVO','QR']::text[])
        WHEN 'pago_funcion' THEN EXISTS (
            SELECT 1 FROM pg_proc WHERE oid=to_regprocedure(objeto)
                AND position('p_metodonotin(''efectivo'',''qr'')' IN regexp_replace(lower(prosrc),'\s+','','g'))>0)
        ELSE FALSE END, FALSE) AS cumple
    FROM requisitos r
)
SELECT migracion,
    CASE WHEN bool_and(cumple) THEN 'OK: cambios detectados' ELSE 'REVISAR: faltan cambios' END AS estado,
    count(*) FILTER (WHERE cumple)::text || '/' || count(*)::text AS comprobaciones,
    COALESCE(string_agg(descripcion, '; ' ORDER BY descripcion) FILTER (WHERE NOT cumple), 'Ninguna') AS pendientes
FROM comprobaciones
GROUP BY migracion
ORDER BY migracion;
