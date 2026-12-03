-- Verifica ventas cobradas, pagos y productos sin ventas sin conservar estos datos.
BEGIN;
DO $$
DECLARE v_producto INTEGER; v_sin_venta INTEGER; v_pedido INTEGER; v_reporte JSONB;
BEGIN
    INSERT INTO public.productos(nombre, precio, activo)
    VALUES ('Producto reporte con venta', 10, TRUE) RETURNING id INTO v_producto;
    INSERT INTO public.productos(nombre, precio, activo)
    VALUES ('Producto reporte sin venta', 12, TRUE) RETURNING id INTO v_sin_venta;
    INSERT INTO public.pedidos(total, direccion_entrega, metodo_pago, estado)
    VALUES (8, 'PARA_LLEVAR', 'QR', 'ENTREGADO') RETURNING id INTO v_pedido;
    INSERT INTO public.detalle_pedidos(pedido_id, producto_id, cantidad, precio_unitario, subtotal)
    VALUES (v_pedido, v_producto, 1, 10, 10);
    INSERT INTO public.ventas(pedido_id, total, metodo_pago, fecha_venta)
    VALUES (v_pedido, 8, 'QR', '2020-03-05 12:00:00-04');
    INSERT INTO public.pedidos(total, direccion_entrega, metodo_pago, estado)
    VALUES (12, 'PARA_LLEVAR', 'EFECTIVO', 'PENDIENTE') RETURNING id INTO v_pedido;
    INSERT INTO public.detalle_pedidos(pedido_id, producto_id, cantidad, precio_unitario, subtotal)
    VALUES (v_pedido, v_sin_venta, 1, 12, 12);

    v_reporte := public.reporte_ventas('2020-03-05 00:00:00-04', '2020-03-06 00:00:00-04');
    IF (v_reporte->>'total')::NUMERIC <> 8
        OR (v_reporte->>'cantidad')::INTEGER <> 1
        OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_reporte->'por_pago') x
            WHERE x->>'metodo_pago'='QR' AND (x->>'cantidad')::INTEGER=1)
        OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_reporte->'por_producto') x
            WHERE x->>'nombre'='Producto reporte con venta' AND (x->>'total')::NUMERIC=10)
        OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_reporte->'ranking_productos') x
            WHERE (x->>'id')::INTEGER=v_producto AND (x->>'cantidad')::INTEGER=1)
        OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_reporte->'ranking_productos') x
            WHERE (x->>'id')::INTEGER=v_sin_venta AND (x->>'cantidad')::INTEGER=0) THEN
        RAISE EXCEPTION 'El reporte de decisiones no coincide con las ventas y el catálogo.';
    END IF;
    v_reporte := public.reporte_ventas('2020-03-06 00:00:00-04', '2020-03-07 00:00:00-04');
    IF (v_reporte->>'total')::NUMERIC <> 0
        OR (v_reporte->>'cantidad')::INTEGER <> 0
        OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_reporte->'ranking_productos') x
            WHERE (x->>'id')::INTEGER=v_producto AND (x->>'cantidad')::INTEGER=0) THEN
        RAISE EXCEPTION 'El periodo sin ventas debe conservar productos con cero.';
    END IF;
END;
$$;
ROLLBACK;
