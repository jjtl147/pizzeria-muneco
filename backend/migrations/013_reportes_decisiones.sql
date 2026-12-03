-- Aplicar una vez después de 012. Amplía reportes sin alterar ventas ni pedidos.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.reporte_ventas(p_desde TIMESTAMPTZ, p_hasta TIMESTAMPTZ)
RETURNS JSONB LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$
    SELECT jsonb_build_object(
        'total', COALESCE((SELECT sum(total) FROM public.ventas
            WHERE fecha_venta >= p_desde AND fecha_venta < p_hasta), 0),
        'cantidad', (SELECT count(*) FROM public.ventas
            WHERE fecha_venta >= p_desde AND fecha_venta < p_hasta),
        'por_pago', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
            SELECT metodo_pago, count(*) AS cantidad, sum(total) AS total
            FROM public.ventas WHERE fecha_venta >= p_desde AND fecha_venta < p_hasta
            GROUP BY metodo_pago ORDER BY metodo_pago
        ) t), '[]'::JSONB),
        'por_dia', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
            SELECT (fecha_venta AT TIME ZONE 'America/La_Paz')::DATE AS fecha,
                   count(*) AS cantidad, sum(total) AS total
            FROM public.ventas WHERE fecha_venta >= p_desde AND fecha_venta < p_hasta
            GROUP BY 1 ORDER BY 1
        ) t), '[]'::JSONB),
        'por_producto', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
            SELECT d.nombre_producto AS nombre, d.tamano,
                   sum(d.cantidad) AS cantidad, sum(d.subtotal) AS total
            FROM public.ventas v JOIN public.detalle_pedidos d ON d.pedido_id = v.pedido_id
            WHERE v.fecha_venta >= p_desde AND v.fecha_venta < p_hasta
            GROUP BY d.nombre_producto, d.tamano
            ORDER BY sum(d.cantidad) DESC, d.nombre_producto, d.tamano
        ) t), '[]'::JSONB),
        -- Incluye productos activos sin ventas para el gráfico de menor rotación.
        'ranking_productos', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
            SELECT p.id, p.nombre, p.tamano,
                   COALESCE(s.cantidad, 0) AS cantidad
            FROM public.productos p
            LEFT JOIN (
                SELECT d.producto_id, sum(d.cantidad) AS cantidad
                FROM public.ventas v
                JOIN public.detalle_pedidos d ON d.pedido_id = v.pedido_id
                WHERE v.fecha_venta >= p_desde AND v.fecha_venta < p_hasta
                GROUP BY d.producto_id
            ) s ON s.producto_id = p.id
            WHERE p.activo IS TRUE
            ORDER BY COALESCE(s.cantidad, 0), p.nombre, p.tamano, p.id
        ) t), '[]'::JSONB),
        'consumo', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (
            SELECT d.nombre_producto AS nombre, d.tamano, sum(d.cantidad) AS cantidad
            FROM public.pedidos p JOIN public.detalle_pedidos d ON d.pedido_id = p.id
            WHERE p.fecha_pedido >= p_desde AND p.fecha_pedido < p_hasta
              AND p.estado <> 'CANCELADO'
            GROUP BY d.nombre_producto, d.tamano
            ORDER BY sum(d.cantidad) DESC LIMIT 50
        ) t), '[]'::JSONB)
    );
$$;

REVOKE ALL ON FUNCTION public.reporte_ventas(TIMESTAMPTZ,TIMESTAMPTZ)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reporte_ventas(TIMESTAMPTZ,TIMESTAMPTZ)
    TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
