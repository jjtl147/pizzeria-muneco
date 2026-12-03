-- Aplicar después de 011. Conserva pedidos, cobros y notas anteriores.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.cupones (
    id SERIAL PRIMARY KEY,
    codigo TEXT NOT NULL UNIQUE CHECK (codigo ~ '^[A-Z0-9-]{3,24}$'),
    porcentaje INTEGER NOT NULL CHECK (porcentaje BETWEEN 1 AND 99),
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    usuario_id INTEGER REFERENCES public.usuarios(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public.cupones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cupones FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.cupones TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.cupones_id_seq TO service_role;

ALTER TABLE public.pedidos
    ADD COLUMN cupon_id INTEGER REFERENCES public.cupones(id),
    ADD COLUMN cupon_codigo TEXT,
    ADD COLUMN cupon_porcentaje INTEGER,
    ADD COLUMN descuento NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (descuento >= 0),
    ADD CONSTRAINT pedidos_cupon_consistente CHECK (
        (cupon_id IS NULL AND cupon_codigo IS NULL AND cupon_porcentaje IS NULL AND descuento=0)
        OR (cupon_id IS NOT NULL AND cupon_codigo IS NOT NULL AND cupon_porcentaje IS NOT NULL
            AND cupon_porcentaje BETWEEN 1 AND 99)
    );

CREATE FUNCTION public.guardar_cupon(p_actor INTEGER,p_cupon INTEGER,p_codigo TEXT,
    p_porcentaje INTEGER,p_activo BOOLEAN,p_version INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v_cupon public.cupones%ROWTYPE;
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede gestionar cupones.' USING ERRCODE='42501';
    END IF;
    p_codigo:=upper(btrim(p_codigo));
    IF p_codigo IS NULL OR p_codigo !~ '^[A-Z0-9-]{3,24}$' OR p_porcentaje IS NULL
        OR p_porcentaje NOT BETWEEN 1 AND 99 OR p_activo IS NULL THEN
        RAISE EXCEPTION 'Ingrese un código válido y un descuento entre 1 y 99 por ciento.';
    END IF;
    IF p_cupon IS NULL THEN
        INSERT INTO public.cupones(codigo,porcentaje,activo,usuario_id)
        VALUES(p_codigo,p_porcentaje,p_activo,p_actor) RETURNING * INTO v_cupon;
    ELSE
        SELECT * INTO v_cupon FROM public.cupones WHERE id=p_cupon FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Cupón no encontrado.' USING ERRCODE='P0002'; END IF;
        IF p_version IS DISTINCT FROM v_cupon.version THEN
            RAISE EXCEPTION 'El cupón cambió. Recargue antes de guardar.' USING ERRCODE='40001';
        END IF;
        IF p_codigo IS DISTINCT FROM v_cupon.codigo THEN RAISE EXCEPTION 'El código no se puede cambiar.'; END IF;
        UPDATE public.cupones SET porcentaje=p_porcentaje,activo=p_activo,version=version+1
        WHERE id=p_cupon RETURNING * INTO v_cupon;
    END IF;
    RETURN to_jsonb(v_cupon);
END;
$$;

CREATE FUNCTION public.crear_pedido_con_cupon(p_usuario_id INTEGER,p_direccion_entrega TEXT,
    p_telefono_contacto TEXT,p_metodo_pago TEXT,p_items JSONB,p_observaciones TEXT,p_codigo TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v_cupon public.cupones%ROWTYPE; v_resultado JSONB; v_pedido public.pedidos%ROWTYPE; v_descuento NUMERIC(10,2);
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_usuario_id AND 'CLIENTE'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un cliente puede realizar pedidos con cupón.' USING ERRCODE='42501';
    END IF;
    -- Impide que el administrador cambie el descuento durante esta compra.
    SELECT * INTO v_cupon FROM public.cupones WHERE codigo=upper(btrim(p_codigo)) FOR SHARE;
    IF NOT FOUND OR NOT v_cupon.activo THEN RAISE EXCEPTION 'El cupón no existe o está inactivo.'; END IF;
    -- Toda la operación, incluidos stock y observaciones, se confirma o revierte junta.
    v_resultado:=public.crear_pedido_con_observaciones(p_usuario_id,p_direccion_entrega,
        p_telefono_contacto,p_metodo_pago,p_items,p_observaciones);
    v_descuento:=round((v_resultado->'pedido'->>'total')::NUMERIC*v_cupon.porcentaje/100,2);
    UPDATE public.pedidos SET cupon_id=v_cupon.id,cupon_codigo=v_cupon.codigo,
        cupon_porcentaje=v_cupon.porcentaje,descuento=v_descuento,total=total-v_descuento
    WHERE id=(v_resultado->'pedido'->>'id')::INTEGER RETURNING * INTO v_pedido;
    RETURN jsonb_set(v_resultado,'{pedido}',to_jsonb(v_pedido));
END;
$$;
REVOKE ALL ON FUNCTION public.guardar_cupon(INTEGER,INTEGER,TEXT,INTEGER,BOOLEAN,INTEGER) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.crear_pedido_con_cupon(INTEGER,TEXT,TEXT,TEXT,JSONB,TEXT,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_cupon(INTEGER,INTEGER,TEXT,INTEGER,BOOLEAN,INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.crear_pedido_con_cupon(INTEGER,TEXT,TEXT,TEXT,JSONB,TEXT,TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.generar_nota_venta(p_actor INTEGER, p_venta INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
    v_roles TEXT[];
    v_venta public.ventas%ROWTYPE;
    v_nota public.notas_venta%ROWTYPE;
    v_items JSONB;
    v_vendedor TEXT;
BEGIN
    SELECT roles INTO v_roles FROM public.usuarios WHERE id=p_actor;
    IF NOT FOUND OR NOT (v_roles && ARRAY['ADMINISTRADOR','VENDEDOR']::TEXT[]) THEN
        RAISE EXCEPTION 'No tiene permiso para generar notas de venta.' USING ERRCODE='42501';
    END IF;
    -- Un mismo bloqueo serializa la emisión: nunca hay dos notas para una venta.
    SELECT * INTO v_venta FROM public.ventas WHERE id=p_venta FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Venta no encontrada.' USING ERRCODE='P0002'; END IF;
    IF NOT ('ADMINISTRADOR'=ANY(v_roles)) AND v_venta.vendedor_id IS DISTINCT FROM p_actor THEN
        RAISE EXCEPTION 'Solo puede generar notas de sus propias ventas.' USING ERRCODE='42501';
    END IF;
    SELECT * INTO v_nota FROM public.notas_venta WHERE venta_id=p_venta;
    IF FOUND THEN RETURN to_jsonb(v_nota); END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'nombre',COALESCE(d.nombre_producto,p.nombre,'Producto'), 'tamano',d.tamano,
        'cantidad',d.cantidad,'precio_unitario',d.precio_unitario,'subtotal',d.subtotal,
        'sabores',d.sabores) ORDER BY d.id),'[]'::JSONB)
    INTO v_items FROM public.detalle_pedidos d LEFT JOIN public.productos p ON p.id=d.producto_id
    WHERE d.pedido_id=v_venta.pedido_id;
    IF jsonb_array_length(v_items)=0 THEN RAISE EXCEPTION 'La venta no tiene detalle disponible.'; END IF;
    SELECT nombre INTO v_vendedor FROM public.usuarios WHERE id=v_venta.vendedor_id;
    INSERT INTO public.notas_venta(venta_id,usuario_id,datos)
    VALUES(p_venta,p_actor,jsonb_build_object(
        'pedido_id',v_venta.pedido_id,'fecha_venta',v_venta.fecha_venta,
        'vendedor',COALESCE(v_vendedor,'Sin registro'),'metodo_pago',v_venta.metodo_pago,
        'total',v_venta.total,'items',v_items,
        'descuento',(SELECT descuento FROM public.pedidos WHERE id=v_venta.pedido_id),
        'cupon_codigo',(SELECT cupon_codigo FROM public.pedidos WHERE id=v_venta.pedido_id),
        'cupon_porcentaje',(SELECT cupon_porcentaje FROM public.pedidos WHERE id=v_venta.pedido_id))) RETURNING * INTO v_nota;
    RETURN to_jsonb(v_nota);
END;
$$;
REVOKE ALL ON FUNCTION public.generar_nota_venta(INTEGER,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generar_nota_venta(INTEGER,INTEGER) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
