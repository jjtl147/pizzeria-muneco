-- Aplicar después de 010. No elimina ni convierte cobros históricos.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- NOT VALID conserva las ventas existentes; las nuevas escrituras solo admiten
-- los dos métodos vigentes. Las ventas históricas son de solo consulta.
ALTER TABLE public.ventas DROP CONSTRAINT ventas_metodo_pago_check;
ALTER TABLE public.ventas ADD CONSTRAINT ventas_metodo_pago_check
    CHECK (metodo_pago IN ('EFECTIVO', 'QR')) NOT VALID;

CREATE FUNCTION public.validar_metodo_pago_pedido()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
    -- Permite gestionar el estado de un pedido histórico sin alterar su método.
    IF TG_OP = 'UPDATE' THEN
        IF NEW.metodo_pago IS NOT DISTINCT FROM OLD.metodo_pago THEN RETURN NEW; END IF;
    END IF;
    IF NEW.metodo_pago IS NULL OR NEW.metodo_pago NOT IN ('EFECTIVO', 'QR') THEN
        RAISE EXCEPTION 'Seleccione EFECTIVO o QR.';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER pedidos_metodo_pago_valido
    BEFORE INSERT OR UPDATE OF metodo_pago ON public.pedidos
    FOR EACH ROW EXECUTE FUNCTION public.validar_metodo_pago_pedido();
REVOKE ALL ON FUNCTION public.validar_metodo_pago_pedido() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_venta(p_actor INTEGER,p_pedido INTEGER,p_metodo TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE v_pedido public.pedidos%ROWTYPE; v_venta public.ventas%ROWTYPE;
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_actor
        AND roles && ARRAY['ADMINISTRADOR','VENDEDOR']::TEXT[]) THEN
        RAISE EXCEPTION 'No tiene permisos para registrar ventas.';
    END IF;
    IF p_metodo IS NULL OR p_metodo NOT IN ('EFECTIVO','QR') THEN
        RAISE EXCEPTION 'Método de pago inválido.';
    END IF;
    SELECT * INTO v_pedido FROM public.pedidos WHERE id=p_pedido FOR UPDATE;
    IF NOT FOUND OR v_pedido.estado<>'ENTREGADO' THEN
        RAISE EXCEPTION 'Solo se puede cobrar un pedido entregado.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.ventas WHERE pedido_id=p_pedido) THEN
        RAISE EXCEPTION 'La venta ya fue registrada.';
    END IF;
    INSERT INTO public.ventas(pedido_id,vendedor_id,total,metodo_pago)
    VALUES(p_pedido,p_actor,v_pedido.total,p_metodo) RETURNING * INTO v_venta;
    UPDATE public.pedidos SET metodo_pago=p_metodo WHERE id=p_pedido;
    RETURN to_jsonb(v_venta);
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
