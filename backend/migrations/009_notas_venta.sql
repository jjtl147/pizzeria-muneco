-- Aplicar después de 008. Emisión opcional de una nota por venta cobrada.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.notas_venta (
    id SERIAL PRIMARY KEY,
    numero TEXT GENERATED ALWAYS AS ('NV-' || lpad(id::TEXT, 10, '0')) STORED UNIQUE NOT NULL,
    venta_id INTEGER NOT NULL UNIQUE REFERENCES public.ventas(id),
    usuario_id INTEGER REFERENCES public.usuarios(id) ON DELETE SET NULL,
    emitida_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    datos JSONB NOT NULL CHECK (jsonb_typeof(datos) = 'object')
);
ALTER TABLE public.notas_venta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notas_venta FROM anon, authenticated;
GRANT SELECT, INSERT ON public.notas_venta TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.notas_venta_id_seq TO service_role;

CREATE FUNCTION public.generar_nota_venta(p_actor INTEGER, p_venta INTEGER)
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
        'total',v_venta.total,'items',v_items)) RETURNING * INTO v_nota;
    RETURN to_jsonb(v_nota);
END;
$$;
REVOKE ALL ON FUNCTION public.generar_nota_venta(INTEGER,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.generar_nota_venta(INTEGER,INTEGER) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
