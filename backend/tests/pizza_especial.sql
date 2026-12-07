-- Ejecutar en una base aislada con migraciones 001–014.
BEGIN;
DO $$
DECLARE a INTEGER; c INTEGER; h INTEGER; p INTEGER; j INTEGER; esp INTEGER;
    s1 INTEGER; s2 INTEGER; otro INTEGER; r JSONB; cfg JSONB; pedido INTEGER;
    antes INTEGER; fallo BOOLEAN; seleccion JSONB;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Admin especial','especial-admin@test.invalid',ARRAY['ADMINISTRADOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente especial','especial-cliente@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    INSERT INTO insumos(nombre,unidad,stock_actual) VALUES('Masa especial SQL','kg',10) RETURNING id INTO h;
    INSERT INTO insumos(nombre,unidad,stock_actual) VALUES('Pepperoni especial SQL','kg',10) RETURNING id INTO p;
    INSERT INTO insumos(nombre,unidad,stock_actual) VALUES('Jamon especial SQL','kg',10) RETURNING id INTO j;
    r:=crear_producto_con_inventario('{"nombre":"Especial SQL","precio":45,"tamano":"Grande"}',10); esp:=(r->>'id')::INTEGER;
    r:=crear_producto_con_inventario('{"nombre":"Pepperoni SQL","precio":40,"tamano":"Grande"}',10); s1:=(r->>'id')::INTEGER;
    r:=crear_producto_con_inventario('{"nombre":"Jamon SQL","precio":60,"tamano":"Grande"}',10); s2:=(r->>'id')::INTEGER;
    r:=crear_producto_con_inventario('{"nombre":"Pequena SQL","precio":20,"tamano":"Pequena"}',10); otro:=(r->>'id')::INTEGER;
    -- La especial no tiene receta; cada sabor tiene su receta completa.
    PERFORM guardar_receta(a,s1,0,jsonb_build_array(jsonb_build_object('insumo_id',h,'cantidad',0.5),jsonb_build_object('insumo_id',p,'cantidad',0.15)));
    PERFORM guardar_receta(a,s2,0,jsonb_build_array(jsonb_build_object('insumo_id',h,'cantidad',0.5),jsonb_build_object('insumo_id',j,'cantidad',0.1)));
    cfg:=jsonb_build_object('cantidades',jsonb_build_array(2),'sabores',jsonb_build_array(s1,s2),'regla_precio','FIJO');
    fallo:=FALSE;
    BEGIN PERFORM configurar_pizza_especial(c,esp,cfg); EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Cliente configuró especial'; END IF;
    PERFORM configurar_pizza_especial(a,esp,cfg);
    seleccion:=jsonb_build_array(jsonb_build_object('producto_id',esp,'cantidad',2,'sabores',jsonb_build_array(s1,s2)));
    r:=crear_pedido_atomico(c,'Especial SQL',NULL,'QR',seleccion); pedido:=(r->'pedido'->>'id')::INTEGER;
    IF (r->'pedido'->>'total')::NUMERIC<>90 OR (SELECT stock_actual FROM insumos WHERE id=h)<>9
        OR (SELECT stock_actual FROM insumos WHERE id=p)<>9.85 OR (SELECT stock_actual FROM insumos WHERE id=j)<>9.9
        OR (SELECT stock_actual FROM inventario WHERE producto_id=esp)<>8
        OR (SELECT stock_actual FROM inventario WHERE producto_id=s1)<>10 THEN
        RAISE EXCEPTION 'Precio, media receta de cada sabor o stock incorrectos';
    END IF;
    IF jsonb_array_length(r->'detalles'->0->'sabores')<>2 THEN RAISE EXCEPTION 'Falta composición histórica'; END IF;
    IF (SELECT (x->>'cantidad')::NUMERIC FROM jsonb_array_elements(r->'detalles'->0->'receta_especial') x
        WHERE (x->>'insumo_id')::INTEGER=h)<>0.5 THEN
        RAISE EXCEPTION 'La masa compartida no suma una pizza completa';
    END IF;
    PERFORM guardar_receta(a,s1,1,jsonb_build_array(jsonb_build_object('insumo_id',p,'cantidad',1)));
    PERFORM cambiar_estado_pedido(a,pedido,'CANCELADO');
    PERFORM cambiar_estado_pedido(a,pedido,'CANCELADO');
    IF EXISTS(SELECT 1 FROM insumos WHERE id IN(h,p,j) AND stock_actual<>10) THEN RAISE EXCEPTION 'Devolución incorrecta'; END IF;
    PERFORM configurar_pizza_especial(a,esp,cfg||'{"regla_precio":"PROMEDIO"}');
    r:=crear_pedido_atomico(c,'Promedio',NULL,'QR',seleccion);
    IF (r->'pedido'->>'total')::NUMERIC<>100 THEN RAISE EXCEPTION 'Promedio incorrecto'; END IF;
    PERFORM cambiar_estado_pedido(a,(r->'pedido'->>'id')::INTEGER,'CANCELADO');
    PERFORM configurar_pizza_especial(a,esp,cfg||'{"regla_precio":"MAYOR"}');
    r:=crear_pedido_atomico(c,'Mayor',NULL,'QR',seleccion);
    IF (r->'pedido'->>'total')::NUMERIC<>120 THEN RAISE EXCEPTION 'Mayor incorrecto'; END IF;
    PERFORM cambiar_estado_pedido(a,(r->'pedido'->>'id')::INTEGER,'CANCELADO');
    SELECT count(*) INTO antes FROM pedidos;
    FOR seleccion IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
        jsonb_build_array(jsonb_build_object('producto_id',esp,'cantidad',1)),
        jsonb_build_array(jsonb_build_object('producto_id',esp,'cantidad',1,'sabores',jsonb_build_array(s1,s1))),
        jsonb_build_array(jsonb_build_object('producto_id',esp,'cantidad',1,'sabores',jsonb_build_array(s1,otro))),
        jsonb_build_array(jsonb_build_object('producto_id',s1,'cantidad',1,'sabores',jsonb_build_array(s1,s2)))
    )) LOOP
        fallo:=FALSE;
        BEGIN PERFORM crear_pedido_atomico(c,'Invalida',NULL,'QR',seleccion); EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
        IF NOT fallo THEN RAISE EXCEPTION 'Combinación inválida aceptada'; END IF;
    END LOOP;
    UPDATE insumos SET stock_actual=0 WHERE id=p;
    fallo:=FALSE;
    BEGIN PERFORM crear_pedido_atomico(c,'Sin ingredientes',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',esp,'cantidad',1,'sabores',jsonb_build_array(s1,s2))));
    EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo OR (SELECT count(*) FROM pedidos)<>antes OR (SELECT stock_actual FROM inventario WHERE producto_id=esp)<>10 THEN
        RAISE EXCEPTION 'Fallo no revirtió pedido y stock';
    END IF;
    IF has_function_privilege('anon','public.configurar_pizza_especial(integer,integer,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Configuración pública'; END IF;
    RAISE NOTICE 'Especial: precios, proporciones, stock, historial y cancelaciones OK';
END;
$$;
ROLLBACK;
