-- RF-11/12/13/16 y HU-10/11/14. Aplicar una vez, después de 005.
-- Decisión del estudiante: recetas automáticas; reserva al confirmar y devolución al cancelar.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.insumos (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL CHECK (nombre = btrim(nombre) AND nombre <> ''),
    unidad TEXT NOT NULL CHECK (unidad IN ('kg', 'g', 'l', 'ml', 'unidad')),
    stock_actual NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_actual >= 0 AND stock_actual <> 'NaN'::NUMERIC),
    stock_minimo NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0 AND stock_minimo <> 'NaN'::NUMERIC),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX insumos_nombre_unico ON public.insumos (lower(nombre));
ALTER TABLE public.productos ADD COLUMN receta_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE public.receta_insumos (
    producto_id INTEGER NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
    insumo_id INTEGER NOT NULL REFERENCES public.insumos(id),
    cantidad NUMERIC(12,3) NOT NULL CHECK (cantidad > 0 AND cantidad <> 'NaN'::NUMERIC),
    PRIMARY KEY (producto_id, insumo_id)
);
CREATE INDEX receta_por_insumo ON public.receta_insumos(insumo_id);

-- Instantánea de la receta aplicada, independiente de posteriores ediciones.
CREATE TABLE public.reservas_insumos (
    pedido_id INTEGER NOT NULL REFERENCES public.pedidos(id),
    insumo_id INTEGER NOT NULL REFERENCES public.insumos(id),
    nombre_insumo TEXT NOT NULL,
    unidad TEXT NOT NULL,
    cantidad NUMERIC(12,3) NOT NULL CHECK (cantidad > 0 AND cantidad <> 'NaN'::NUMERIC),
    reservado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    consumido_en TIMESTAMPTZ,
    devuelto_en TIMESTAMPTZ,
    PRIMARY KEY (pedido_id, insumo_id),
    CHECK (consumido_en IS NULL OR devuelto_en IS NULL)
);
CREATE INDEX reservas_por_semana ON public.reservas_insumos(consumido_en);
CREATE INDEX reservas_pendientes ON public.reservas_insumos(reservado_en) WHERE consumido_en IS NULL AND devuelto_en IS NULL;
-- NULL identifica pedidos anteriores: no se reconstruyen recetas históricas ni se cambia su stock.
ALTER TABLE public.pedidos ADD COLUMN insumos_reservados BOOLEAN;
ALTER TABLE public.pedidos ALTER COLUMN insumos_reservados SET DEFAULT FALSE;

ALTER TABLE public.insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receta_insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservas_insumos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.insumos, public.receta_insumos, public.reservas_insumos FROM anon, authenticated;
GRANT ALL ON public.insumos, public.receta_insumos, public.reservas_insumos TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.insumos_id_seq TO service_role;

CREATE FUNCTION public.guardar_insumo(p_actor INTEGER, p_insumo INTEGER, p_datos JSONB, p_version INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_insumo public.insumos%ROWTYPE;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede gestionar insumos.';
    END IF;
    IF p_insumo IS NULL THEN
        INSERT INTO public.insumos(nombre,unidad,stock_actual,stock_minimo,activo)
        VALUES (p_datos->>'nombre',p_datos->>'unidad',(p_datos->>'stock_actual')::NUMERIC,
                (p_datos->>'stock_minimo')::NUMERIC,(p_datos->>'activo')::BOOLEAN)
        RETURNING * INTO v_insumo;
    ELSE
        SELECT * INTO v_insumo FROM public.insumos WHERE id=p_insumo FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Insumo no encontrado.' USING ERRCODE='P0002'; END IF;
        IF p_version IS DISTINCT FROM v_insumo.version THEN
            RAISE EXCEPTION 'El insumo cambió. Recargue los datos antes de guardar.' USING ERRCODE='40001';
        END IF;
        IF p_datos->>'unidad' IS DISTINCT FROM v_insumo.unidad THEN
            RAISE EXCEPTION 'La unidad de un insumo registrado no se puede cambiar.';
        END IF;
        UPDATE public.insumos SET nombre=p_datos->>'nombre',
            stock_actual=(p_datos->>'stock_actual')::NUMERIC,
            stock_minimo=(p_datos->>'stock_minimo')::NUMERIC,
            activo=(p_datos->>'activo')::BOOLEAN, version=version+1, actualizado_en=CURRENT_TIMESTAMP
        WHERE id=p_insumo RETURNING * INTO v_insumo;
    END IF;
    RETURN to_jsonb(v_insumo);
END;
$$;

CREATE FUNCTION public.guardar_receta(p_actor INTEGER,p_producto INTEGER,p_version INTEGER,p_items JSONB)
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
        INSERT INTO public.receta_insumos(producto_id,insumo_id,cantidad)
        VALUES (p_producto,(v_item->>'insumo_id')::INTEGER,(v_item->>'cantidad')::NUMERIC);
    END LOOP;
    UPDATE public.productos SET receta_version=receta_version+1 WHERE id=p_producto;
    RETURN jsonb_build_object('version',v_version+1);
END;
$$;

CREATE FUNCTION public.reservar_insumos_pedido()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_linea RECORD; v_insumo public.insumos%ROWTYPE;
BEGIN
    -- crear_pedido_atomico actualiza el total solo después de guardar todos los detalles.
    -- Las filas de productos ya están bloqueadas por esa transacción; guardar_receta usa el mismo bloqueo.
    IF NEW.estado='PENDIENTE' AND NEW.stock_descontado IS TRUE AND NEW.insumos_reservados IS FALSE THEN
        FOR v_linea IN
            SELECT r.insumo_id,sum(r.cantidad*d.cantidad) AS cantidad
            FROM public.detalle_pedidos d JOIN public.receta_insumos r ON r.producto_id=d.producto_id
            WHERE d.pedido_id=NEW.id GROUP BY r.insumo_id ORDER BY r.insumo_id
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
CREATE TRIGGER pedido_reserva_insumos BEFORE UPDATE OF total,estado ON public.pedidos
FOR EACH ROW EXECUTE FUNCTION public.reservar_insumos_pedido();

CREATE FUNCTION public.reporte_consumo_insumos(p_desde TIMESTAMPTZ,p_hasta TIMESTAMPTZ)
RETURNS JSONB LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
    SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::JSONB) FROM (
        SELECT insumo_id,nombre_insumo,unidad,
            COALESCE(sum(cantidad) FILTER (WHERE consumido_en>=p_desde AND consumido_en<p_hasta),0) AS consumido,
            COALESCE(sum(cantidad) FILTER (WHERE consumido_en IS NULL AND devuelto_en IS NULL
                AND reservado_en>=p_desde AND reservado_en<p_hasta),0) AS reservado
        FROM public.reservas_insumos
        WHERE (consumido_en>=p_desde AND consumido_en<p_hasta)
           OR (consumido_en IS NULL AND devuelto_en IS NULL AND reservado_en>=p_desde AND reservado_en<p_hasta)
        GROUP BY insumo_id,nombre_insumo,unidad ORDER BY lower(nombre_insumo),insumo_id
    ) t;
$$;

REVOKE ALL ON FUNCTION public.guardar_insumo(INTEGER,INTEGER,JSONB,INTEGER),
    public.guardar_receta(INTEGER,INTEGER,INTEGER,JSONB),public.reservar_insumos_pedido(),
    public.reporte_consumo_insumos(TIMESTAMPTZ,TIMESTAMPTZ) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_insumo(INTEGER,INTEGER,JSONB,INTEGER),
    public.guardar_receta(INTEGER,INTEGER,INTEGER,JSONB),public.reservar_insumos_pedido(),
    public.reporte_consumo_insumos(TIMESTAMPTZ,TIMESTAMPTZ) TO service_role;

COMMIT;
-- Verificación de instalación: deben aparecer tres tablas y el trigger.
SELECT to_regclass('public.insumos'),to_regclass('public.receta_insumos'),to_regclass('public.reservas_insumos');
