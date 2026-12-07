-- Aplicar después de 013. Las pizzas combinadas usan la fracción de la receta
-- completa de cada sabor seleccionado; no requieren receta propia ni marcas es_base.
-- Conserva productos, recetas, pedidos y reservas existentes. Las recetas históricas
-- siguen guardadas en detalle_pedidos.receta_especial.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.crear_pedido_atomico(
    p_usuario_id INTEGER, p_direccion_entrega TEXT, p_telefono_contacto TEXT,
    p_metodo_pago TEXT, p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_linea RECORD;
    v_producto public.productos%ROWTYPE;
    v_stock INTEGER;
    v_sabores JSONB;
    v_receta JSONB;
    v_precio NUMERIC(10,2);
    v_ids JSONB;
    v_n INTEGER;
    v_sabor public.productos%ROWTYPE;
    v_id INTEGER;
    v_pedido public.pedidos%ROWTYPE;
    v_detalle public.detalle_pedidos%ROWTYPE;
    v_detalles JSONB := '[]'::JSONB;
    v_total NUMERIC(10, 2) := 0;
BEGIN
    IF p_usuario_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.usuarios WHERE id = p_usuario_id
    ) THEN
        RAISE EXCEPTION 'Usuario no encontrado.';
    END IF;
    IF p_direccion_entrega IS NULL OR btrim(p_direccion_entrega) = ''
       OR p_metodo_pago IS NULL OR btrim(p_metodo_pago) = '' THEN
        RAISE EXCEPTION 'La dirección y el método de pago son obligatorios.';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Los ítems deben ser una lista.';
    END IF;
    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'El pedido debe contener al menos un producto.';
    END IF;
    -- Validar también en PostgreSQL antes de realizar conversiones o escrituras.
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
        IF jsonb_typeof(v_item) <> 'object'
           OR jsonb_typeof(v_item->'producto_id') IS DISTINCT FROM 'number'
           OR jsonb_typeof(v_item->'cantidad') IS DISTINCT FROM 'number'
           OR (v_item->>'producto_id') !~ '^[1-9][0-9]*$'
           OR (v_item->>'cantidad') !~ '^[1-9][0-9]*$' THEN
            RAISE EXCEPTION 'Cada ítem requiere producto_id y cantidad enteros positivos.';
        END IF;
        IF (v_item->>'producto_id')::NUMERIC > 2147483647
           OR (v_item->>'cantidad')::NUMERIC > 2147483647 THEN
            RAISE EXCEPTION 'El ID o la cantidad supera el máximo permitido.';
        END IF;
        IF v_item ? 'sabores' THEN
            IF jsonb_typeof(v_item->'sabores') IS DISTINCT FROM 'array' THEN
                RAISE EXCEPTION 'Los sabores deben ser una lista.';
            END IF;
            IF jsonb_array_length(v_item->'sabores') NOT IN (2,4) THEN
                RAISE EXCEPTION 'Seleccione dos o cuatro sabores.';
            END IF;
            IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_item->'sabores') s
                WHERE jsonb_typeof(s)<>'number' OR s::TEXT !~ '^[1-9][0-9]*$'
                OR s::TEXT::NUMERIC>2147483647) THEN
                RAISE EXCEPTION 'Los sabores requieren IDs enteros positivos.';
            END IF;
            IF (SELECT count(DISTINCT s) FROM jsonb_array_elements(v_item->'sabores') s)
                <>jsonb_array_length(v_item->'sabores') THEN
                RAISE EXCEPTION 'No repita sabores en una misma pizza.';
            END IF;
        END IF;
    END LOOP;

    -- Bloquear todos los productos y sabores en un único orden global.
    -- Serializa cambios de receta/configuración con el pedido.
    PERFORM id FROM public.productos WHERE id IN (
        SELECT (value->>'producto_id')::INTEGER FROM jsonb_array_elements(p_items)
        UNION SELECT s::INTEGER FROM jsonb_array_elements(p_items) i,
            LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(i->'sabores')='array'
                THEN i->'sabores' ELSE '[]'::JSONB END) s
    ) ORDER BY id FOR UPDATE;

    INSERT INTO public.pedidos (usuario_id, total, direccion_entrega, telefono_contacto, metodo_pago, stock_descontado)
    VALUES (p_usuario_id, 0, btrim(p_direccion_entrega), p_telefono_contacto, p_metodo_pago, TRUE)
    RETURNING * INTO v_pedido;

    -- Agrupar productos repetidos y bloquear siempre en orden de ID.
    -- Los bloqueos duran hasta terminar la transacción y evitan sobreventa.
    FOR v_linea IN
        SELECT (value->>'producto_id')::INTEGER AS producto_id,
               COALESCE((SELECT jsonb_agg(s::INTEGER ORDER BY s::INTEGER)
                   FROM jsonb_array_elements_text(value->'sabores') s),'[]'::JSONB) AS sabores,
               sum((value->>'cantidad')::BIGINT) AS cantidad
        FROM jsonb_array_elements(p_items)
        GROUP BY 1,2
        ORDER BY producto_id, sabores
    LOOP
        IF v_linea.cantidad > 2147483647 THEN
            RAISE EXCEPTION 'La cantidad acumulada supera el máximo permitido.';
        END IF;
        SELECT * INTO v_producto FROM public.productos
        WHERE id = v_linea.producto_id FOR UPDATE;
        IF NOT FOUND OR v_producto.activo IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'El producto % no está disponible.', v_linea.producto_id;
        END IF;

        v_ids := v_linea.sabores;
        v_n := jsonb_array_length(v_ids);
        v_sabores := '[]'::JSONB;
        v_receta := NULL;
        v_precio := v_producto.precio;
        IF v_producto.especial IS NULL THEN
            IF v_n>0 THEN RAISE EXCEPTION 'Este producto no admite sabores.'; END IF;
        ELSE
            IF NOT (v_producto.especial->'cantidades' @> to_jsonb(v_n)) THEN
                RAISE EXCEPTION 'La cantidad de sabores no está habilitada para este tamaño.';
            END IF;
            FOR v_id IN SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids) LOOP
                SELECT * INTO v_sabor FROM productos WHERE id=v_id;
                IF NOT FOUND OR v_sabor.activo IS DISTINCT FROM TRUE OR v_sabor.especial IS NOT NULL
                    OR NULLIF(lower(btrim(v_sabor.tamano)),'') IS DISTINCT FROM NULLIF(lower(btrim(v_producto.tamano)),'')
                    OR NOT (v_producto.especial->'sabores' @> to_jsonb(v_id)) THEN
                    RAISE EXCEPTION 'Uno de los sabores no está habilitado para este tamaño.';
                END IF;
                IF NOT EXISTS(SELECT 1 FROM receta_insumos WHERE producto_id=v_id) THEN
                    RAISE EXCEPTION 'Configure la receta de %.',v_sabor.nombre;
                END IF;
                v_sabores := v_sabores || jsonb_build_array(jsonb_build_object(
                    'id',v_id,'nombre',v_sabor.nombre,'porcion', '1/'||v_n));
            END LOOP;
            IF v_producto.especial->>'regla_precio'='PROMEDIO' THEN
                SELECT round(avg(precio),2) INTO v_precio FROM productos WHERE id IN
                    (SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids));
            ELSIF v_producto.especial->>'regla_precio'='MAYOR' THEN
                SELECT max(precio) INTO v_precio FROM productos WHERE id IN
                    (SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids));
            END IF;
            -- Cada sabor aporta una fracción de su receta completa. Al agrupar por insumo,
            -- la masa, el queso y la salsa compartidos suman una pizza entera si ambas
            -- recetas usan la misma cantidad. Guardar la receta aplicada en el detalle
            -- para que cambios posteriores no alteren reservas ni cancelaciones.
            SELECT jsonb_agg(jsonb_build_object('insumo_id',insumo_id,'cantidad',cantidad)
                ORDER BY insumo_id) INTO v_receta
            FROM (
                SELECT insumo_id, sum(cantidad)/v_n AS cantidad
                FROM receta_insumos
                WHERE producto_id IN (SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids))
                GROUP BY insumo_id
            ) receta;
        END IF;

        SELECT stock_actual INTO v_stock FROM public.inventario
        WHERE producto_id = v_linea.producto_id FOR UPDATE;
        IF NOT FOUND OR v_stock < v_linea.cantidad THEN
            RAISE EXCEPTION 'Stock insuficiente para el producto %.', v_linea.producto_id;
        END IF;

        INSERT INTO public.detalle_pedidos
            (pedido_id, producto_id, cantidad, precio_unitario, subtotal, sabores, receta_especial)
        VALUES (v_pedido.id, v_producto.id, v_linea.cantidad,
                v_precio, v_precio * v_linea.cantidad, v_sabores, v_receta)
        RETURNING * INTO v_detalle;

        UPDATE public.inventario
        SET stock_actual = stock_actual - v_linea.cantidad, actualizado_en = CURRENT_TIMESTAMP
        WHERE producto_id = v_producto.id;
        v_total := v_total + v_detalle.subtotal;
        v_detalles := v_detalles || jsonb_build_array(to_jsonb(v_detalle));
    END LOOP;

    UPDATE public.pedidos SET total = v_total WHERE id = v_pedido.id
    RETURNING * INTO v_pedido;
    RETURN jsonb_build_object('pedido', to_jsonb(v_pedido), 'detalles', v_detalles);
    -- Cualquier excepción revierte pedido, detalles y stock automáticamente.
END;
$$;


NOTIFY pgrst, 'reload schema';
COMMIT;
