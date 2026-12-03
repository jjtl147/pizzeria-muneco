BEGIN;
DO $$
DECLARE a INTEGER; c INTEGER; p INTEGER; cu INTEGER; pedido INTEGER; v INTEGER; ins INTEGER; r JSONB; n JSONB; anterior JSONB; stock INTEGER; cantidad_pedidos INTEGER;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Admin cupón','cupon-admin@test.invalid',ARRAY['ADMINISTRADOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente cupón','cupon-cliente@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    r:=crear_producto_con_inventario('{"nombre":"Pizza cupón SQL","precio":25.55,"tamano":"Grande"}',10); p:=(r->>'id')::INTEGER;
    INSERT INTO insumos(nombre,unidad,stock_actual) VALUES('Harina cupón','kg',10) RETURNING id INTO ins;
    PERFORM guardar_receta(a,p,0,jsonb_build_array(jsonb_build_object('insumo_id',ins,'cantidad',1)));
    r:=guardar_cupon(a,NULL,' promo-15 ',15,TRUE,NULL); cu:=(r->>'id')::INTEGER;
    IF r->>'codigo'<>'PROMO-15' THEN RAISE EXCEPTION 'Código sin normalizar'; END IF;
    BEGIN
        PERFORM guardar_cupon(c,NULL,'ILEGAL',10,TRUE,NULL);
        RAISE EXCEPTION 'Cliente administró cupones' USING ERRCODE='XX000';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
        PERFORM guardar_cupon(a,NULL,'promo-15',10,TRUE,NULL);
        RAISE EXCEPTION 'Código repetido aceptado' USING ERRCODE='XX000';
    EXCEPTION WHEN unique_violation THEN NULL; END;
    r:=crear_pedido_con_cupon(c,'Para llevar',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',2)),'Sin cebolla','promo-15');
    pedido:=(r->'pedido'->>'id')::INTEGER;
    IF (r->'pedido'->>'descuento')::NUMERIC<>7.67 OR (r->'pedido'->>'total')::NUMERIC<>43.43
        OR r->'pedido'->>'observaciones'<>'Sin cebolla' THEN RAISE EXCEPTION 'Descuento o pedido incorrecto: %',r; END IF;
    IF (SELECT sum(subtotal) FROM detalle_pedidos WHERE pedido_id=pedido)<>51.10
        OR (SELECT stock_actual FROM inventario WHERE producto_id=p)<>8 THEN RAISE EXCEPTION 'Alteró detalles o stock'; END IF;
    IF (SELECT stock_actual FROM insumos WHERE id=ins)<>8 THEN RAISE EXCEPTION 'Reserva duplicada al aplicar descuento'; END IF;
    SELECT to_jsonb(t) INTO anterior FROM pedidos t WHERE id=pedido;
    PERFORM guardar_cupon(a,cu,'PROMO-15',20,FALSE,1);
    IF anterior IS DISTINCT FROM (SELECT to_jsonb(t) FROM pedidos t WHERE id=pedido) THEN RAISE EXCEPTION 'Cambió descuento histórico'; END IF;
    BEGIN
        PERFORM guardar_cupon(a,cu,'PROMO-15',30,TRUE,1);
        RAISE EXCEPTION 'Edición obsoleta aceptada' USING ERRCODE='XX000';
    EXCEPTION WHEN serialization_failure THEN NULL; END;
    SELECT count(*) INTO cantidad_pedidos FROM pedidos;
    BEGIN
        PERFORM crear_pedido_con_cupon(c,'Para llevar',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',1)),'','PROMO-15');
        RAISE EXCEPTION 'Cupón inactivo aceptado' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    IF (SELECT count(*) FROM pedidos)<>cantidad_pedidos OR (SELECT stock_actual FROM inventario WHERE producto_id=p)<>8 THEN
        RAISE EXCEPTION 'Cupón inválido modificó pedido/stock'; END IF;
    UPDATE pedidos SET estado='ENTREGADO' WHERE id=pedido;
    r:=registrar_venta(a,pedido,'QR'); v:=(r->>'id')::INTEGER;
    IF (r->>'total')::NUMERIC<>43.43 THEN RAISE EXCEPTION 'Cobro sin descuento'; END IF;
    r:=reporte_ventas(CURRENT_TIMESTAMP-INTERVAL '1 second',CURRENT_TIMESTAMP+INTERVAL '1 second');
    IF (r->>'total')::NUMERIC<>43.43 THEN RAISE EXCEPTION 'Reporte no refleja el cobro descontado'; END IF;
    n:=generar_nota_venta(a,v);
    IF (n->'datos'->>'total')::NUMERIC<>43.43 OR (n->'datos'->>'descuento')::NUMERIC<>7.67
        OR n->'datos'->>'cupon_codigo'<>'PROMO-15' OR (n->'datos'->>'cupon_porcentaje')::INTEGER<>15 THEN
        RAISE EXCEPTION 'Nota sin descuento histórico'; END IF;
    IF generar_nota_venta(a,v) IS DISTINCT FROM n THEN RAISE EXCEPTION 'Reimpresión cambió'; END IF;
    PERFORM guardar_cupon(a,cu,'PROMO-15',20,TRUE,2);
    r:=crear_pedido_con_cupon(c,'En local',NULL,'EFECTIVO',jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',1)),'','PROMO-15');
    PERFORM cambiar_estado_pedido(a,(r->'pedido'->>'id')::INTEGER,'CANCELADO');
    IF (SELECT stock_actual FROM inventario WHERE producto_id=p)<>8 THEN RAISE EXCEPTION 'Cancelación no devolvió stock'; END IF;
    IF (SELECT stock_actual FROM insumos WHERE id=ins)<>8 THEN RAISE EXCEPTION 'Cancelación no devuelve insumos'; END IF;
    SELECT count(*) INTO cantidad_pedidos FROM pedidos;
    BEGIN
        PERFORM crear_pedido_con_cupon(c,'Para llevar',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',100)),'','PROMO-15');
        RAISE EXCEPTION 'Stock insuficiente aceptado' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    IF (SELECT count(*) FROM pedidos)<>cantidad_pedidos OR (SELECT stock_actual FROM inventario WHERE producto_id=p)<>8 THEN
        RAISE EXCEPTION 'No revirtió la compra fallida'; END IF;
    IF has_table_privilege('anon','cupones','SELECT') OR has_table_privilege('authenticated','cupones','UPDATE')
        OR has_function_privilege('authenticated','crear_pedido_con_cupon(integer,text,text,text,jsonb,text,text)','EXECUTE') THEN
        RAISE EXCEPTION 'Cupones expuestos públicamente'; END IF;
END $$;
ROLLBACK;
