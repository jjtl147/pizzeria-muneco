BEGIN;
DO $$
DECLARE c INTEGER; p INTEGER; i INTEGER; r JSONB; antes INTEGER; pedidos_antes INTEGER; items JSONB;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente observaciones','observaciones@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    r := crear_producto_con_inventario('{"nombre":"Producto observaciones","precio":20}',5);
    p := (r->>'id')::INTEGER;
    INSERT INTO insumos(nombre,unidad,stock_actual,stock_minimo) VALUES('Ingrediente observaciones','kg',10,0) RETURNING id INTO i;
    INSERT INTO receta_insumos(producto_id,insumo_id,cantidad) VALUES(p,i,1);
    items := jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',1));
    r := crear_pedido_con_observaciones(c,'Calle prueba',NULL,'EFECTIVO',items,'  Llamar al llegar  ');
    IF r->'pedido'->>'observaciones' <> 'Llamar al llegar' OR
       (SELECT observaciones FROM pedidos WHERE id=(r->'pedido'->>'id')::INTEGER) <> 'Llamar al llegar' THEN
        RAISE EXCEPTION 'No se conservaron las observaciones';
    END IF;
    IF (SELECT stock_actual FROM insumos WHERE id=i) <> 9 OR
       (SELECT count(*) FROM reservas_insumos WHERE pedido_id=(r->'pedido'->>'id')::INTEGER) <> 1 THEN
        RAISE EXCEPTION 'Guardar observaciones duplicó o perdió la reserva de ingredientes';
    END IF;
    SELECT stock_actual INTO antes FROM inventario WHERE producto_id=p;
    SELECT count(*) INTO pedidos_antes FROM pedidos;
    BEGIN
        PERFORM crear_pedido_con_observaciones(c,'Calle',NULL,'EFECTIVO',items,repeat('x',501));
        RAISE EXCEPTION 'Se aceptaron más de 500 caracteres' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    BEGIN
        PERFORM crear_pedido_con_observaciones(c,'Calle',NULL,'EFECTIVO',items,NULL);
        RAISE EXCEPTION 'Se aceptó NULL' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    IF (SELECT stock_actual FROM inventario WHERE producto_id=p) <> antes OR
       (SELECT count(*) FROM pedidos) <> pedidos_antes THEN
        RAISE EXCEPTION 'Una validación fallida alteró pedido o stock';
    END IF;
    r := crear_pedido_atomico(c,'Sin observación',NULL,'EFECTIVO',items);
    IF r->'pedido'->>'observaciones' <> '' THEN RAISE EXCEPTION 'Se rompió compatibilidad'; END IF;
    BEGIN
        UPDATE pedidos SET observaciones=repeat('x',501) WHERE id=(r->'pedido'->>'id')::INTEGER;
        RAISE EXCEPTION 'La tabla aceptó texto extenso' USING ERRCODE='XX000';
    EXCEPTION WHEN check_violation THEN NULL; END;
    IF has_function_privilege('anon','crear_pedido_con_observaciones(integer,text,text,text,jsonb,text)','EXECUTE') OR
       has_function_privilege('authenticated','crear_pedido_con_observaciones(integer,text,text,text,jsonb,text)','EXECUTE') THEN
        RAISE EXCEPTION 'RPC expuesta al público';
    END IF;
END $$;
ROLLBACK;
