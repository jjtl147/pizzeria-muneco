-- Aplicar después de 007. Proveedor principal opcional por insumo.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.proveedores (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL CHECK (nombre=btrim(nombre) AND nombre<>''),
    telefono VARCHAR(20) NOT NULL DEFAULT '',
    email VARCHAR(150) NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    usuario_id INTEGER REFERENCES public.usuarios(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version>0),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX proveedores_nombre_unico ON public.proveedores(lower(nombre));
ALTER TABLE public.insumos ADD COLUMN proveedor_id INTEGER REFERENCES public.proveedores(id);
CREATE INDEX insumos_por_proveedor ON public.insumos(proveedor_id);
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.proveedores FROM anon, authenticated;
GRANT ALL ON public.proveedores TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.proveedores_id_seq TO service_role;

CREATE FUNCTION public.guardar_proveedor(p_actor INTEGER,p_proveedor INTEGER,p_datos JSONB,p_version INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v_proveedor public.proveedores%ROWTYPE;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede gestionar proveedores.';
    END IF;
    IF p_proveedor IS NULL THEN
        INSERT INTO public.proveedores(nombre,telefono,email,direccion,activo,usuario_id)
        VALUES(p_datos->>'nombre',p_datos->>'telefono',p_datos->>'email',p_datos->>'direccion',
               (p_datos->>'activo')::BOOLEAN,p_actor) RETURNING * INTO v_proveedor;
    ELSE
        SELECT * INTO v_proveedor FROM public.proveedores WHERE id=p_proveedor FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Proveedor no encontrado.' USING ERRCODE='P0002'; END IF;
        IF p_version IS DISTINCT FROM v_proveedor.version THEN
            RAISE EXCEPTION 'El proveedor cambió. Recargue antes de guardar.' USING ERRCODE='40001';
        END IF;
        UPDATE public.proveedores SET nombre=p_datos->>'nombre',telefono=p_datos->>'telefono',
            email=p_datos->>'email',direccion=p_datos->>'direccion',activo=(p_datos->>'activo')::BOOLEAN,
            usuario_id=p_actor,version=version+1,actualizado_en=CURRENT_TIMESTAMP
        WHERE id=p_proveedor RETURNING * INTO v_proveedor;
    END IF;
    RETURN to_jsonb(v_proveedor);
END;
$$;
REVOKE ALL ON FUNCTION public.guardar_proveedor(INTEGER,INTEGER,JSONB,INTEGER) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_proveedor(INTEGER,INTEGER,JSONB,INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.guardar_insumo(p_actor INTEGER, p_insumo INTEGER, p_datos JSONB, p_version INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_insumo public.insumos%ROWTYPE;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.usuarios WHERE id=p_actor AND 'ADMINISTRADOR'=ANY(roles)) THEN
        RAISE EXCEPTION 'Solo un administrador puede gestionar insumos.';
    END IF;
    IF p_datos->>'proveedor_id' IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.proveedores WHERE id=(p_datos->>'proveedor_id')::INTEGER AND activo
    ) AND NOT EXISTS (
        SELECT 1 FROM public.insumos WHERE id=p_insumo AND proveedor_id=(p_datos->>'proveedor_id')::INTEGER
    ) THEN
        RAISE EXCEPTION 'Seleccione un proveedor activo.';
    END IF;
    IF p_insumo IS NULL THEN
        INSERT INTO public.insumos(nombre,unidad,stock_actual,stock_minimo,activo,proveedor_id)
        VALUES (p_datos->>'nombre',p_datos->>'unidad',(p_datos->>'stock_actual')::NUMERIC,
                (p_datos->>'stock_minimo')::NUMERIC,(p_datos->>'activo')::BOOLEAN,(p_datos->>'proveedor_id')::INTEGER)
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
        UPDATE public.insumos SET proveedor_id=CASE WHEN p_datos ? 'proveedor_id' THEN (p_datos->>'proveedor_id')::INTEGER ELSE proveedor_id END, nombre=p_datos->>'nombre',
            stock_actual=(p_datos->>'stock_actual')::NUMERIC,
            stock_minimo=(p_datos->>'stock_minimo')::NUMERIC,
            activo=(p_datos->>'activo')::BOOLEAN, version=version+1, actualizado_en=CURRENT_TIMESTAMP
        WHERE id=p_insumo RETURNING * INTO v_insumo;
    END IF;
    RETURN to_jsonb(v_insumo);
END;
$$;


COMMIT;
