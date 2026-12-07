-- SOLO para el proyecto Supabase antiguo usado desde backend/.env.
-- Conserva TODAS las filas de usuarios y todas las identidades de Auth.
-- Reemplaza el resto de datos de public por un menú basado en la foto proporcionada
-- y ventas FICTICIAS distribuidas durante los últimos 16 meses.
-- Antes de ejecutar: guardar un respaldo privado con respaldar_antes_de_limpieza.py.
-- Ejecutar completo una sola vez en SQL Editor del proyecto ANTIGUO con rol postgres.
-- La guarda reconoce el proyecto de pruebas por el administrador y Pizza Test.
-- Si falla cualquier instrucción, BEGIN/COMMIT revierte limpieza y carga juntas.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '180s';

LOCK TABLE public.notas_venta, public.ventas, public.historial_estados,
    public.reservas_insumos, public.detalle_pedidos, public.pedidos,
    public.receta_insumos, public.inventario, public.productos,
    public.insumos, public.proveedores, public.categorias,
    public.cupones, public.usuarios IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    v_usuarios_antes INTEGER[];
    v_usuarios_despues INTEGER[];
    v_admin INTEGER := 10;
    v_cliente INTEGER;
    v_categoria INTEGER;
    v_proveedor_secos INTEGER;
    v_proveedor_frescos INTEGER;
    v_insumo_ids INTEGER[] := '{}'::INTEGER[];
    v_producto_ids INTEGER[] := '{}'::INTEGER[];
    v_producto INTEGER;
    v_insumo INTEGER;
    v_pedido INTEGER;
    v_venta INTEGER;
    v_resultado JSONB;
    v_items JSONB;
    v_fecha TIMESTAMPTZ;
    v_pizza INTEGER;
    v_tamano INTEGER;
    v_factor NUMERIC;
    v_extra INTEGER;
    v_extras INTEGER[];
    v_i INTEGER;
    v_j INTEGER;
    v_k INTEGER;
    v_nombres TEXT[] := ARRAY[
        'Especial de la casa', 'Caprichosa', 'Jamón tropical', 'Hawaiana',
        'Cuatro estaciones', 'Criolla', 'Cuatro carnes', 'Española',
        'Vegetariana', 'Napolitana', 'Calzone clásica', 'Calabreza',
        'Crispy', 'Barbecue'
    ];
    v_descripciones TEXT[] := ARRAY[
        'Tocino, zalami y peperoni.',
        'Jamón, carne, tomate y cebolla.',
        'Jamón, piña y durazno.',
        'Jamón, piña y cereza.',
        'Jamón, peperoni, salchicha y champiñón.',
        'Carne, cebolla, tomate y locoto.',
        'Jamón, tocino, salchicha y carne de res.',
        'Jamón, peperoni, salchicha, tomate y pimiento morrón.',
        'Cebolla, tomate, pimentón y champiñón.',
        'Jamón y tomate.',
        'Jamón y champiñón.',
        'Peperoni, cebolla, tomate y pimentón.',
        'Jamón, choclo y pimentón.',
        'Carne de res, morrón, salsa barbecue, tomate y cebolla.'
    ];
    v_tamanos TEXT[] := ARRAY[
        'Estudiantil', 'Pequeña', 'Mediana', 'Grande',
        'Familiar', 'Súper', 'Jumbo', 'Interminable'
    ];
    v_precios NUMERIC[] := ARRAY[23, 35, 55, 65, 80, 100, 165, 185];
    -- Escalas y cantidades de receta son ficticias para demostrar inventario.
    v_factores NUMERIC[] := ARRAY[0.45, 0.70, 1.00, 1.20, 1.50, 1.80, 2.80, 3.20];
    v_ingredientes TEXT[] := ARRAY[
        'Harina', 'Queso mozzarella', 'Salsa de tomate', 'Tocino',
        'Zalami', 'Peperoni', 'Jamón', 'Carne de res', 'Tomate',
        'Cebolla', 'Piña', 'Durazno', 'Cereza', 'Salchicha',
        'Champiñón', 'Locoto', 'Pimiento morrón', 'Pimentón',
        'Choclo', 'Salsa barbecue'
    ];
BEGIN
    SELECT COALESCE(array_agg(id ORDER BY id), '{}'::INTEGER[])
    INTO v_usuarios_antes FROM public.usuarios;

    IF NOT EXISTS (
        SELECT 1 FROM public.usuarios
        WHERE id = v_admin AND auth_user_id IS NOT NULL
          AND 'ADMINISTRADOR' = ANY(roles)
    ) OR NOT EXISTS (
        SELECT 1 FROM public.productos WHERE id = 5 AND nombre = 'Pizza Test'
    ) THEN
        RAISE EXCEPTION 'No parece ser el proyecto LOCAL antiguo; no se modificó nada.';
    END IF;

    SELECT id INTO v_cliente FROM public.usuarios
    WHERE auth_user_id IS NOT NULL AND 'CLIENTE' = ANY(roles)
    ORDER BY CASE WHEN id = v_admin THEN 1 ELSE 0 END, id LIMIT 1;
    IF v_cliente IS NULL THEN
        RAISE EXCEPTION 'No hay cliente con Auth para los pedidos de demostración.';
    END IF;

    -- El orden respeta todas las claves foráneas. Nunca se toca usuarios ni auth.users.
    DELETE FROM public.notas_venta;
    DELETE FROM public.ventas;
    DELETE FROM public.historial_estados;
    DELETE FROM public.reservas_insumos;
    DELETE FROM public.detalle_pedidos;
    DELETE FROM public.pedidos;
    DELETE FROM public.receta_insumos;
    DELETE FROM public.inventario;
    DELETE FROM public.productos;
    DELETE FROM public.insumos;
    DELETE FROM public.proveedores;
    DELETE FROM public.categorias;
    DELETE FROM public.cupones;

    INSERT INTO public.categorias(nombre, descripcion)
    VALUES ('Pizzas', 'Las catorce variedades y ocho tamaños del menú de Pizzería Muñeco.')
    RETURNING id INTO v_categoria;

    INSERT INTO public.proveedores(nombre, usuario_id)
    VALUES ('Insumos secos (demostración)', v_admin)
    RETURNING id INTO v_proveedor_secos;
    INSERT INTO public.proveedores(nombre, usuario_id)
    VALUES ('Frescos y carnes (demostración)', v_admin)
    RETURNING id INTO v_proveedor_frescos;

    FOR v_k IN 1..array_length(v_ingredientes, 1) LOOP
        INSERT INTO public.insumos
            (nombre, unidad, stock_actual, stock_minimo, activo, proveedor_id)
        VALUES (
            v_ingredientes[v_k], 'g',
            CASE WHEN v_k <= 3 THEN 100000 ELSE 40000 END,
            2000, TRUE,
            CASE WHEN v_k <= 3 THEN v_proveedor_secos ELSE v_proveedor_frescos END
        ) RETURNING id INTO v_insumo;
        v_insumo_ids := array_append(v_insumo_ids, v_insumo);
    END LOOP;

    -- Una fila por combinación pizza/tamaño: 14 × 8 = 112 productos.
    FOR v_i IN 1..14 LOOP
        v_extras := CASE v_i
            WHEN 1 THEN ARRAY[4,5,6]
            WHEN 2 THEN ARRAY[7,8,9,10]
            WHEN 3 THEN ARRAY[7,11,12]
            WHEN 4 THEN ARRAY[7,11,13]
            WHEN 5 THEN ARRAY[7,6,14,15]
            WHEN 6 THEN ARRAY[8,10,9,16]
            WHEN 7 THEN ARRAY[7,4,14,8]
            WHEN 8 THEN ARRAY[7,6,14,9,17]
            WHEN 9 THEN ARRAY[10,9,18,15]
            WHEN 10 THEN ARRAY[7,9]
            WHEN 11 THEN ARRAY[7,15]
            WHEN 12 THEN ARRAY[6,10,9,18]
            WHEN 13 THEN ARRAY[7,19,18]
            ELSE ARRAY[8,17,20,9,10]
        END;
        FOR v_j IN 1..8 LOOP
            v_factor := v_factores[v_j];
            v_producto := (public.crear_producto_con_inventario(
                jsonb_build_object(
                    'nombre', v_nombres[v_i],
                    'descripcion', v_descripciones[v_i],
                    'precio', v_precios[v_j],
                    'categoria_id', v_categoria,
                    'tamano', v_tamanos[v_j]
                ), 180
            )->>'id')::INTEGER;
            v_producto_ids := array_append(v_producto_ids, v_producto);
            INSERT INTO public.receta_insumos(producto_id, insumo_id, cantidad, es_base)
            VALUES
                (v_producto, v_insumo_ids[1], 180 * v_factor, FALSE),
                (v_producto, v_insumo_ids[2], 130 * v_factor, FALSE),
                (v_producto, v_insumo_ids[3], 80 * v_factor, FALSE);
            FOREACH v_extra IN ARRAY v_extras LOOP
                INSERT INTO public.receta_insumos(producto_id, insumo_id, cantidad, es_base)
                VALUES (v_producto, v_insumo_ids[v_extra], 35 * v_factor, FALSE);
            END LOOP;
            UPDATE public.productos SET receta_version = 1 WHERE id = v_producto;
        END LOOP;
    END LOOP;

    -- 160 ventas ficticias en fechas pasadas, hasta unos 16 meses atrás.
    -- La elección ponderada deja variedades populares y otras con pocas ventas.
    FOR v_i IN 0..159 LOOP
        v_pizza := CASE
            WHEN v_i % 10 < 3 THEN 1
            WHEN v_i % 10 < 5 THEN 2
            WHEN v_i % 10 = 5 THEN 4
            WHEN v_i % 10 = 6 THEN 5
            WHEN v_i % 10 = 7 THEN 8
            WHEN v_i % 10 = 8 THEN 9
            ELSE 3 + ((v_i / 10) % 12)
        END;
        v_tamano := CASE
            WHEN v_i % 20 = 0 THEN 1
            WHEN v_i % 20 < 3 THEN 2
            WHEN v_i % 20 < 9 THEN 3
            WHEN v_i % 20 < 14 THEN 4
            WHEN v_i % 20 < 17 THEN 5
            WHEN v_i % 20 = 17 THEN 6
            WHEN v_i % 20 = 18 THEN 7
            ELSE 8
        END;
        v_items := jsonb_build_array(jsonb_build_object(
            'producto_id', v_producto_ids[(v_pizza - 1) * 8 + v_tamano],
            'cantidad', CASE WHEN v_i % 6 = 0 THEN 2 ELSE 1 END
        ));
        IF v_i % 7 = 0 THEN
            v_items := v_items || jsonb_build_array(jsonb_build_object(
                'producto_id', v_producto_ids[((v_pizza + 4) % 14) * 8 + 3],
                'cantidad', 1
            ));
        END IF;
        v_resultado := public.venta_directa(
            v_admin, v_items,
            CASE WHEN v_i % 4 = 0 THEN 'QR' ELSE 'EFECTIVO' END
        );
        v_pedido := (v_resultado->>'pedido_id')::INTEGER;
        v_venta := (v_resultado->'venta'->>'id')::INTEGER;
        v_fecha := now() - INTERVAL '1 hour' - v_i * INTERVAL '3 days'
            - make_interval(hours => v_i % 9, mins => (v_i * 11) % 60);
        UPDATE public.pedidos SET fecha_pedido = v_fecha WHERE id = v_pedido;
        UPDATE public.ventas SET fecha_venta = v_fecha WHERE id = v_venta;
        UPDATE public.historial_estados SET fecha = v_fecha WHERE pedido_id = v_pedido;
        UPDATE public.reservas_insumos
        SET reservado_en = v_fecha,
            consumido_en = CASE WHEN consumido_en IS NOT NULL THEN v_fecha ELSE NULL END
        WHERE pedido_id = v_pedido;
        IF v_i % 20 = 0 THEN
            PERFORM public.generar_nota_venta(v_admin, v_venta);
            UPDATE public.notas_venta SET emitida_en = v_fecha WHERE venta_id = v_venta;
        END IF;
    END LOOP;

    -- Situaciones actuales para demostrar gestión y alertas de inventario.
    v_resultado := public.crear_pedido_atomico(v_cliente, 'Pedido de prueba local', NULL,
        'EFECTIVO', jsonb_build_array(jsonb_build_object(
            'producto_id', v_producto_ids[3], 'cantidad', 1)));
    v_resultado := public.crear_pedido_atomico(v_cliente, 'Pedido de prueba local', NULL,
        'QR', jsonb_build_array(jsonb_build_object(
            'producto_id', v_producto_ids[12], 'cantidad', 1)));
    v_pedido := (v_resultado->'pedido'->>'id')::INTEGER;
    PERFORM public.cambiar_estado_pedido(v_admin, v_pedido, 'EN_PREPARACION');
    v_resultado := public.crear_pedido_atomico(v_cliente, 'Pedido de prueba local', NULL,
        'EFECTIVO', jsonb_build_array(jsonb_build_object(
            'producto_id', v_producto_ids[24], 'cantidad', 1)));
    v_pedido := (v_resultado->'pedido'->>'id')::INTEGER;
    PERFORM public.cambiar_estado_pedido(v_admin, v_pedido, 'CANCELADO');
    UPDATE public.inventario SET stock_actual = 4
    WHERE producto_id = ANY(ARRAY[v_producto_ids[8], v_producto_ids[40], v_producto_ids[112]]);
    UPDATE public.insumos SET stock_actual = 1500
    WHERE id = v_insumo_ids[19];

    SELECT COALESCE(array_agg(id ORDER BY id), '{}'::INTEGER[])
    INTO v_usuarios_despues FROM public.usuarios;
    IF v_usuarios_despues IS DISTINCT FROM v_usuarios_antes
       OR (SELECT count(*) FROM public.productos) <> 112
       OR (SELECT count(*) FROM public.ventas) <> 160
       OR (SELECT count(*) FROM public.pedidos) <> 163 THEN
        RAISE EXCEPTION 'La comprobación final falló; se revierte toda la transacción.';
    END IF;
END;
$$;

COMMIT;

SELECT
    (SELECT count(*) FROM public.usuarios) AS usuarios_conservados,
    (SELECT count(*) FROM public.productos) AS productos,
    (SELECT count(DISTINCT nombre) FROM public.productos) AS pizzas,
    (SELECT count(DISTINCT tamano) FROM public.productos) AS tamanos,
    (SELECT count(*) FROM public.insumos) AS insumos,
    (SELECT count(*) FROM public.ventas) AS ventas_historicas,
    (SELECT count(*) FROM public.pedidos) AS pedidos_totales,
    (SELECT min(fecha_venta) FROM public.ventas) AS primera_venta,
    (SELECT max(fecha_venta) FROM public.ventas) AS ultima_venta;

-- El bucket storage.productos no se vacía con SQL; sus archivos antiguos se
-- respaldan y eliminan por la API Storage en un paso separado.
