-- Aplicar después de 009. Conserva los pedidos y las funciones anteriores.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.pedidos ADD COLUMN observaciones TEXT NOT NULL DEFAULT ''
    CHECK (char_length(observaciones) <= 500);

CREATE FUNCTION public.crear_pedido_con_observaciones(
    p_usuario_id INTEGER, p_direccion_entrega TEXT, p_telefono_contacto TEXT,
    p_metodo_pago TEXT, p_items JSONB, p_observaciones TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_resultado JSONB; v_pedido public.pedidos%ROWTYPE;
BEGIN
    IF p_observaciones IS NULL OR char_length(p_observaciones) > 500 THEN
        RAISE EXCEPTION 'Las observaciones admiten hasta 500 caracteres.';
    END IF;
    -- Pedido, detalles, stock y observaciones se guardan en la misma transacción.
    v_resultado := public.crear_pedido_atomico(p_usuario_id, p_direccion_entrega,
        p_telefono_contacto, p_metodo_pago, p_items);
    UPDATE public.pedidos SET observaciones = btrim(p_observaciones)
        WHERE id = (v_resultado->'pedido'->>'id')::INTEGER RETURNING * INTO v_pedido;
    RETURN jsonb_set(v_resultado, '{pedido}', to_jsonb(v_pedido));
END;
$$;

REVOKE ALL ON FUNCTION public.crear_pedido_con_observaciones(INTEGER,TEXT,TEXT,TEXT,JSONB,TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_pedido_con_observaciones(INTEGER,TEXT,TEXT,TEXT,JSONB,TEXT)
    TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
