-- SOLO en el proyecto Supabase que quedará para desarrollo, DESPUÉS de separar
-- Dokploy hacia otro proyecto. Todos los importes y registros son ficticios.
-- Ejecutar completo, una sola vez, en SQL Editor con el rol postgres.
-- El guardia identifica el proyecto de prueba actual; si sus datos cambian,
-- revisar el estado antes de modificar este script. Todo se confirma o revierte.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    v_categoria INTEGER;
    v_productos INTEGER[] := '{}'::INTEGER[];
    v_harina INTEGER;
    v_queso INTEGER;
    v_salsa INTEGER;
    v_pepperoni INTEGER;
    v_verduras INTEGER;
    v_items JSONB;
    v_resultado JSONB;
    v_pedido INTEGER;
    v_venta INTEGER;
    v_fecha TIMESTAMPTZ;
    v_i INTEGER;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.usuarios WHERE id=10
        AND auth_user_id IS NOT NULL AND 'ADMINISTRADOR'=ANY(roles))
        OR NOT EXISTS (SELECT 1 FROM public.productos WHERE id=5 AND nombre='Pizza Test') THEN
        RAISE EXCEPTION 'Este no parece ser el proyecto de desarrollo esperado. No se cargó nada.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.categorias WHERE nombre='Demostración') THEN
        RAISE EXCEPTION 'La demostración ya se inició. Revise los datos antes de repetir.';
    END IF;

    INSERT INTO public.categorias(nombre,descripcion)
    VALUES ('Demostración','Datos ficticios para probar la aplicación; no son ventas reales.')
    RETURNING id INTO v_categoria;

    v_productos := array_append(v_productos,
        (public.crear_producto_con_inventario(jsonb_build_object(
            'nombre','Demo Pizza Margarita','descripcion','Producto ficticio de demostración',
            'precio',12,'categoria_id',v_categoria,'tamano','grande'),80)->>'id')::INTEGER);
    v_productos := array_append(v_productos,
        (public.crear_producto_con_inventario(jsonb_build_object(
            'nombre','Demo Pizza Pepperoni','descripcion','Producto ficticio de demostración',
            'precio',15,'categoria_id',v_categoria,'tamano','grande'),80)->>'id')::INTEGER);
    v_productos := array_append(v_productos,
        (public.crear_producto_con_inventario(jsonb_build_object(
            'nombre','Demo Pizza Vegetariana','descripcion','Producto ficticio de demostración',
            'precio',14,'categoria_id',v_categoria,'tamano','grande'),80)->>'id')::INTEGER);
    v_productos := array_append(v_productos,
        (public.crear_producto_con_inventario(jsonb_build_object(
            'nombre','Demo Pizza sin ventas','descripcion','Muestra el ranking de cero ventas',
            'precio',13,'categoria_id',v_categoria,'tamano','grande'),80)->>'id')::INTEGER);

    INSERT INTO public.insumos(nombre,unidad,stock_actual,stock_minimo,activo)
    VALUES ('Demo harina','g',100000,1000,TRUE),
           ('Demo queso','g',100000,1000,TRUE),
           ('Demo salsa','g',100000,1000,TRUE),
           ('Demo pepperoni','g',100000,1000,TRUE),
           ('Demo verduras','g',100000,1000,TRUE);
    SELECT id INTO v_harina FROM public.insumos WHERE nombre='Demo harina';
    SELECT id INTO v_queso FROM public.insumos WHERE nombre='Demo queso';
    SELECT id INTO v_salsa FROM public.insumos WHERE nombre='Demo salsa';
    SELECT id INTO v_pepperoni FROM public.insumos WHERE nombre='Demo pepperoni';
    SELECT id INTO v_verduras FROM public.insumos WHERE nombre='Demo verduras';

    PERFORM public.guardar_receta(10,v_productos[1],0,jsonb_build_array(
        jsonb_build_object('insumo_id',v_harina,'cantidad',150),
        jsonb_build_object('insumo_id',v_queso,'cantidad',120),
        jsonb_build_object('insumo_id',v_salsa,'cantidad',70)));
    PERFORM public.guardar_receta(10,v_productos[2],0,jsonb_build_array(
        jsonb_build_object('insumo_id',v_harina,'cantidad',150),
        jsonb_build_object('insumo_id',v_queso,'cantidad',120),
        jsonb_build_object('insumo_id',v_salsa,'cantidad',70),
        jsonb_build_object('insumo_id',v_pepperoni,'cantidad',40)));
    PERFORM public.guardar_receta(10,v_productos[3],0,jsonb_build_array(
        jsonb_build_object('insumo_id',v_harina,'cantidad',150),
        jsonb_build_object('insumo_id',v_queso,'cantidad',120),
        jsonb_build_object('insumo_id',v_salsa,'cantidad',70),
        jsonb_build_object('insumo_id',v_verduras,'cantidad',60)));
    PERFORM public.guardar_receta(10,v_productos[4],0,jsonb_build_array(
        jsonb_build_object('insumo_id',v_harina,'cantidad',150),
        jsonb_build_object('insumo_id',v_queso,'cantidad',120),
        jsonb_build_object('insumo_id',v_salsa,'cantidad',70)));

    -- Treinta cobros ficticios repartidos en seis meses, con efectivo y QR.
    -- Las RPC aplican las mismas reglas de stock y recetas que la aplicación.
    FOR v_i IN 0..29 LOOP
        v_items := jsonb_build_array(jsonb_build_object(
            'producto_id',v_productos[1+(v_i%3)], 'cantidad',1+(v_i%3)));
        v_resultado := public.venta_directa(10,v_items,
            CASE WHEN v_i%3=0 THEN 'QR' ELSE 'EFECTIVO' END);
        v_pedido := (v_resultado->>'pedido_id')::INTEGER;
        v_venta := (v_resultado->'venta'->>'id')::INTEGER;
        v_fecha := ((((now() AT TIME ZONE 'America/La_Paz')::DATE - v_i*6)::TIMESTAMP)
            AT TIME ZONE 'America/La_Paz')
            + INTERVAL '12 hours';
        UPDATE public.pedidos SET fecha_pedido=v_fecha WHERE id=v_pedido;
        UPDATE public.ventas SET fecha_venta=v_fecha WHERE id=v_venta;
        UPDATE public.historial_estados SET fecha=v_fecha WHERE pedido_id=v_pedido;
        UPDATE public.reservas_insumos SET reservado_en=v_fecha,
            consumido_en=CASE WHEN consumido_en IS NOT NULL THEN v_fecha ELSE NULL END
        WHERE pedido_id=v_pedido;
        IF v_i IN (0,12,24) THEN
            PERFORM public.generar_nota_venta(10,v_venta);
        END IF;
    END LOOP;

    -- Pedidos pendientes y cancelados para demostrar el flujo operativo.
    v_resultado := public.crear_pedido_atomico(16,'Pedido ficticio de demostración',NULL,
        'EFECTIVO',jsonb_build_array(jsonb_build_object('producto_id',v_productos[1],'cantidad',1)));
    v_resultado := public.crear_pedido_atomico(16,'Pedido ficticio de demostración',NULL,
        'QR',jsonb_build_array(jsonb_build_object('producto_id',v_productos[2],'cantidad',1)));
    v_pedido := (v_resultado->'pedido'->>'id')::INTEGER;
    PERFORM public.cambiar_estado_pedido(10,v_pedido,'EN_PREPARACION');
    v_resultado := public.crear_pedido_atomico(16,'Pedido ficticio de demostración',NULL,
        'EFECTIVO',jsonb_build_array(jsonb_build_object('producto_id',v_productos[3],'cantidad',1)));
    v_pedido := (v_resultado->'pedido'->>'id')::INTEGER;
    PERFORM public.cambiar_estado_pedido(10,v_pedido,'CANCELADO');
END;
$$;

SELECT 'Datos ficticios listos: 4 productos, 5 insumos, 4 recetas, 30 ventas y 3 pedidos operativos.' AS resultado;
COMMIT;
