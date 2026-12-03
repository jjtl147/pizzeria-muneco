-- Aplicar después de 006. Conserva productos, pedidos y reservas anteriores.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.productos ADD COLUMN especial JSONB;
ALTER TABLE public.receta_insumos ADD COLUMN es_base BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.detalle_pedidos ADD COLUMN sabores JSONB NOT NULL DEFAULT '[]'::JSONB;
ALTER TABLE public.detalle_pedidos ADD COLUMN receta_especial JSONB;

CREATE FUNCTION public.configurar_pizza_especial(p_actor INTEGER,p_producto INTEGER,p_config JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v_producto public.productos%ROWTYPE; v_id INTEGER;
BEGIN
    IF NOT EXISTS(SELECT 1 FROM usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede configurar pizzas especiales.';
    END IF;
    -- Mismo orden que crear_pedido_atomico; no convertir IDs antes de validarlos.
    IF p_config IS NOT NULL THEN
        IF jsonb_typeof(p_config) IS DISTINCT FROM 'object'
            OR jsonb_typeof(p_config->'sabores') IS DISTINCT FROM 'array'
            OR jsonb_typeof(p_config->'cantidades') IS DISTINCT FROM 'array'
            OR p_config->>'regla_precio' IS NULL
            OR p_config->>'regla_precio' NOT IN ('FIJO','PROMEDIO','MAYOR') THEN
            RAISE EXCEPTION 'Configuración de pizza especial inválida.';
        END IF;
        IF jsonb_array_length(p_config->'sabores') NOT BETWEEN 2 AND 100
            OR jsonb_array_length(p_config->'cantidades') NOT BETWEEN 1 AND 2
            OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_config->'cantidades') n WHERE n NOT IN ('2'::JSONB,'4'::JSONB))
            OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_config->'sabores') n
                WHERE jsonb_typeof(n)<>'number' OR n::TEXT !~ '^[1-9][0-9]*$' OR n::TEXT::NUMERIC>2147483647) THEN
            RAISE EXCEPTION 'Seleccione tamaños de combinación y sabores válidos.';
        END IF;
        IF (SELECT count(DISTINCT n) FROM jsonb_array_elements(p_config->'sabores') n)
            <>jsonb_array_length(p_config->'sabores')
            OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_config->'cantidades') n
                WHERE n::INTEGER>jsonb_array_length(p_config->'sabores')) THEN
            RAISE EXCEPTION 'Habilite suficientes sabores distintos.';
        END IF;
    END IF;
    PERFORM id FROM productos WHERE id=p_producto OR id IN
        (SELECT value::INTEGER FROM jsonb_array_elements_text(p_config->'sabores')) ORDER BY id FOR UPDATE;
    SELECT * INTO v_producto FROM productos WHERE id=p_producto;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no encontrado.' USING ERRCODE='P0002'; END IF;
    IF p_config IS NOT NULL THEN
        IF NULLIF(btrim(v_producto.tamano),'') IS NULL THEN
            RAISE EXCEPTION 'Asigne primero el tamaño de la pizza especial.';
        END IF;
        FOR v_id IN SELECT value::INTEGER FROM jsonb_array_elements_text(p_config->'sabores') LOOP
            IF v_id=p_producto OR NOT EXISTS(SELECT 1 FROM productos WHERE id=v_id AND activo
                AND especial IS NULL AND lower(btrim(tamano))=lower(btrim(v_producto.tamano))) THEN
                RAISE EXCEPTION 'Habilite solo sabores activos del mismo tamaño, sin otras especiales.';
            END IF;
        END LOOP;
    END IF;
    UPDATE productos SET especial=p_config WHERE id=p_producto RETURNING * INTO v_producto;
    RETURN to_jsonb(v_producto);
END;
$$;
REVOKE ALL ON FUNCTION public.configurar_pizza_especial(INTEGER,INTEGER,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.configurar_pizza_especial(INTEGER,INTEGER,JSONB) TO service_role;

CREATE OR REPLACE FUNCTION public.guardar_receta(p_actor INTEGER,p_producto INTEGER,p_version INTEGER,p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_version INTEGER; v_item JSONB;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede gestionar recetas.';
    END IF;
    SELECT receta_version INTO v_version FROM public.productos WHERE id=p_producto FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no encontrado.' USING ERRCODE='P0002'; END IF;
    IF p_version IS DISTINCT FROM v_version THEN
        RAISE EXCEPTION 'La receta cambió. Recargue antes de guardar.' USING ERRCODE='40001';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items)<>'array' THEN
        RAISE EXCEPTION 'La receta debe contener una lista de insumos.';
    END IF;
    DELETE FROM public.receta_insumos WHERE producto_id=p_producto;
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY (value->>'insumo_id')::INTEGER LOOP
        PERFORM 1 FROM public.insumos WHERE id=(v_item->>'insumo_id')::INTEGER AND activo FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Uno de los insumos no existe o está inactivo.'; END IF;
        INSERT INTO public.receta_insumos(producto_id,insumo_id,cantidad,es_base)
        VALUES (p_producto,(v_item->>'insumo_id')::INTEGER,(v_item->>'cantidad')::NUMERIC,COALESCE((v_item->>'es_base')::BOOLEAN,FALSE));
    END LOOP;
    UPDATE public.productos SET receta_version=receta_version+1 WHERE id=p_producto;
    RETURN jsonb_build_object('version',v_version+1);
END;
$$;

CREATE OR REPLACE FUNCTION public.reservar_insumos_pedido()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_linea RECORD; v_insumo public.insumos%ROWTYPE;
BEGIN
    -- crear_pedido_atomico actualiza el total solo después de guardar todos los detalles.
    -- Las filas de productos ya están bloqueadas por esa transacción; guardar_receta usa el mismo bloqueo.
    IF NEW.estado='PENDIENTE' AND NEW.stock_descontado IS TRUE AND NEW.insumos_reservados IS FALSE THEN
        FOR v_linea IN
            SELECT insumo_id,ceil(sum(cantidad)*1000)/1000 AS cantidad FROM (
                SELECT r.insumo_id,r.cantidad*d.cantidad AS cantidad
                FROM public.detalle_pedidos d JOIN public.receta_insumos r ON r.producto_id=d.producto_id
                WHERE d.pedido_id=NEW.id AND d.receta_especial IS NULL
                UNION ALL
                SELECT (r->>'insumo_id')::INTEGER,(r->>'cantidad')::NUMERIC*d.cantidad
                FROM public.detalle_pedidos d CROSS JOIN LATERAL jsonb_array_elements(d.receta_especial) r
                WHERE d.pedido_id=NEW.id
            ) receta GROUP BY insumo_id ORDER BY insumo_id
        LOOP
            -- Un único orden global de bloqueo, incluso con ingredientes compartidos entre pizzas.
            SELECT * INTO v_insumo FROM public.insumos WHERE id=v_linea.insumo_id FOR UPDATE;
            IF NOT v_insumo.activo OR v_insumo.stock_actual < v_linea.cantidad THEN
                RAISE EXCEPTION 'Insumo no disponible o insuficiente: %.',v_insumo.nombre;
            END IF;
            UPDATE public.insumos SET stock_actual=stock_actual-v_linea.cantidad,
                version=version+1,actualizado_en=CURRENT_TIMESTAMP WHERE id=v_linea.insumo_id;
            INSERT INTO public.reservas_insumos(pedido_id,insumo_id,nombre_insumo,unidad,cantidad)
            VALUES (NEW.id,v_insumo.id,v_insumo.nombre,v_insumo.unidad,v_linea.cantidad);
        END LOOP;
        NEW.insumos_reservados := TRUE;
    END IF;
    IF NEW.estado='CANCELADO' AND OLD.estado<>'CANCELADO' AND OLD.insumos_reservados IS TRUE THEN
        FOR v_linea IN SELECT * FROM public.reservas_insumos
            WHERE pedido_id=NEW.id AND devuelto_en IS NULL ORDER BY insumo_id FOR UPDATE
        LOOP
            UPDATE public.insumos SET stock_actual=stock_actual+v_linea.cantidad,
                version=version+1,actualizado_en=CURRENT_TIMESTAMP WHERE id=v_linea.insumo_id;
            UPDATE public.reservas_insumos SET devuelto_en=CURRENT_TIMESTAMP
                WHERE pedido_id=NEW.id AND insumo_id=v_linea.insumo_id;
        END LOOP;
        NEW.insumos_reservados := FALSE;
    END IF;
    IF NEW.estado='ENTREGADO' AND OLD.estado<>'ENTREGADO' AND NEW.insumos_reservados IS TRUE THEN
        UPDATE public.reservas_insumos SET consumido_en=CURRENT_TIMESTAMP
            WHERE pedido_id=NEW.id AND devuelto_en IS NULL AND consumido_en IS NULL;
    END IF;
    RETURN NEW;
END;
$$;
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
            IF NOT EXISTS(SELECT 1 FROM receta_insumos WHERE producto_id=v_producto.id) THEN
                RAISE EXCEPTION 'Configure la receta base de la pizza especial.';
            END IF;
            FOR v_id IN SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids) LOOP
                SELECT * INTO v_sabor FROM productos WHERE id=v_id;
                IF NOT FOUND OR v_sabor.activo IS DISTINCT FROM TRUE OR v_sabor.especial IS NOT NULL
                    OR NULLIF(lower(btrim(v_sabor.tamano)),'') IS DISTINCT FROM NULLIF(lower(btrim(v_producto.tamano)),'')
                    OR NOT (v_producto.especial->'sabores' @> to_jsonb(v_id)) THEN
                    RAISE EXCEPTION 'Uno de los sabores no está habilitado para este tamaño.';
                END IF;
                IF NOT EXISTS(SELECT 1 FROM receta_insumos WHERE producto_id=v_id AND NOT es_base) THEN
                    RAISE EXCEPTION 'Configure los ingredientes de sabor de %.',v_sabor.nombre;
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
            -- La base especial se usa completa; los sabores solo aportan sus ingredientes
            -- adicionales. Conservar precisión hasta agregar todas las unidades del pedido.
            SELECT jsonb_agg(jsonb_build_object('insumo_id',insumo_id,'cantidad',cantidad)) INTO v_receta
            FROM (SELECT insumo_id,sum(cantidad) cantidad FROM (
                SELECT insumo_id,cantidad FROM receta_insumos WHERE producto_id=v_producto.id
                UNION ALL
                SELECT insumo_id,cantidad/v_n FROM receta_insumos WHERE NOT es_base
                    AND producto_id IN (SELECT value::INTEGER FROM jsonb_array_elements_text(v_ids))
            ) partes GROUP BY insumo_id) receta;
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
