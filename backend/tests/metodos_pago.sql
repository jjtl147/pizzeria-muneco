BEGIN;
DO $$
DECLARE a INTEGER; c INTEGER; p INTEGER; pedido INTEGER; r JSONB; items JSONB;
    antes INTEGER; pedidos_antes INTEGER; ventas_antes INTEGER; metodo TEXT;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Operador pagos','pagos-op@test.invalid',ARRAY['VENDEDOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente pagos','pagos-cl@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    r := crear_producto_con_inventario('{"nombre":"Producto pagos","precio":20}',10);
    p := (r->>'id')::INTEGER;
    items := jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',1));
    FOREACH metodo IN ARRAY ARRAY['EFECTIVO','QR'] LOOP
        r := venta_directa(a,items,metodo);
        IF r->'venta'->>'metodo_pago' <> metodo THEN RAISE EXCEPTION 'Se perdió el método válido'; END IF;
    END LOOP;
    r := crear_pedido_atomico(c,'Calle',NULL,'QR',items);
    pedido := (r->'pedido'->>'id')::INTEGER;
    UPDATE pedidos SET estado='ENTREGADO' WHERE id=pedido;
    SELECT stock_actual INTO antes FROM inventario WHERE producto_id=p;
    SELECT count(*) INTO pedidos_antes FROM pedidos;
    SELECT count(*) INTO ventas_antes FROM ventas;
    FOREACH metodo IN ARRAY ARRAY['TARJETA','CHEQUE',NULL] LOOP
        BEGIN
            PERFORM crear_pedido_atomico(c,'Calle',NULL,metodo,items);
            RAISE EXCEPTION 'Se aceptó método inválido al pedir' USING ERRCODE='XX000';
        EXCEPTION WHEN raise_exception THEN NULL; END;
        BEGIN
            PERFORM venta_directa(a,items,metodo);
            RAISE EXCEPTION 'Se aceptó método inválido en venta local' USING ERRCODE='XX000';
        EXCEPTION WHEN raise_exception THEN NULL; END;
        BEGIN
            PERFORM registrar_venta(a,pedido,metodo);
            RAISE EXCEPTION 'Se aceptó método inválido al cobrar' USING ERRCODE='XX000';
        EXCEPTION WHEN raise_exception THEN NULL; END;
        BEGIN
            INSERT INTO pedidos(total,direccion_entrega,metodo_pago) VALUES(0,'Directo',metodo);
            RAISE EXCEPTION 'Se aceptó método inválido por INSERT' USING ERRCODE='XX000';
        EXCEPTION WHEN raise_exception THEN NULL; END;
        BEGIN
            UPDATE pedidos SET metodo_pago=metodo WHERE id=pedido;
            RAISE EXCEPTION 'Se aceptó método inválido por UPDATE' USING ERRCODE='XX000';
        EXCEPTION WHEN raise_exception THEN NULL; END;
    END LOOP;
    BEGIN
        INSERT INTO ventas(pedido_id,vendedor_id,total,metodo_pago) VALUES(pedido,a,20,'TARJETA');
        RAISE EXCEPTION 'La tabla de ventas aceptó un método no admitido' USING ERRCODE='XX000';
    EXCEPTION WHEN check_violation THEN NULL; END;
    IF (SELECT stock_actual FROM inventario WHERE producto_id=p) <> antes OR
       (SELECT count(*) FROM pedidos) <> pedidos_antes OR
       (SELECT count(*) FROM ventas) <> ventas_antes THEN
        RAISE EXCEPTION 'El rechazo alteró pedidos, ventas o stock';
    END IF;
    r := registrar_venta(a,pedido,'EFECTIVO');
    IF r->>'metodo_pago' <> 'EFECTIVO' THEN RAISE EXCEPTION 'Falló cobro permitido'; END IF;
END $$;
ROLLBACK;
