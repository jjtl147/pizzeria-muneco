-- Solo para una base de pruebas, después de 006. Revierte sus datos al terminar.
BEGIN;
DO $$
DECLARE a INTEGER; c INTEGER; v INTEGER; harina INTEGER; queso INTEGER;
    mediana INTEGER; familiar INTEGER; pedido INTEGER; pedido2 INTEGER;
    r JSONB; filas JSONB; fallo BOOLEAN; antes INTEGER; version_actual INTEGER;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Admin insumos','insumos-admin@test.invalid',ARRAY['ADMINISTRADOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente insumos','insumos-cliente@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Vendedor insumos','insumos-vendedor@test.invalid',ARRAY['VENDEDOR']) RETURNING id INTO v;
    r := guardar_insumo(a,NULL,'{"nombre":"Harina SQL","unidad":"kg","stock_actual":"10.250","stock_minimo":2,"activo":true}',NULL);
    harina := (r->>'id')::INTEGER;
    r := guardar_insumo(a,NULL,'{"nombre":"Queso SQL","unidad":"kg","stock_actual":5,"stock_minimo":1,"activo":true}',NULL);
    queso := (r->>'id')::INTEGER;
    fallo := FALSE;
    BEGIN PERFORM guardar_insumo(v,NULL,'{"nombre":"No autorizado","unidad":"kg","stock_actual":0,"stock_minimo":0,"activo":true}',NULL);
    EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Vendedor pudo crear insumos'; END IF;
    fallo := FALSE;
    BEGIN PERFORM guardar_insumo(a,NULL,'{"nombre":"harina sql","unidad":"kg","stock_actual":0,"stock_minimo":0,"activo":true}',NULL);
    EXCEPTION WHEN unique_violation THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Nombre duplicado aceptado'; END IF;

    r := crear_producto_con_inventario('{"nombre":"Pizza insumos","precio":20,"tamano":"Mediana"}',10);
    mediana := (r->>'id')::INTEGER;
    r := crear_producto_con_inventario('{"nombre":"Pizza insumos","precio":30,"tamano":"Familiar"}',10);
    familiar := (r->>'id')::INTEGER;
    PERFORM guardar_receta(a,mediana,0,jsonb_build_array(jsonb_build_object('insumo_id',harina,'cantidad',0.25),jsonb_build_object('insumo_id',queso,'cantidad',0.15)));
    PERFORM guardar_receta(a,familiar,0,jsonb_build_array(jsonb_build_object('insumo_id',harina,'cantidad',0.5),jsonb_build_object('insumo_id',queso,'cantidad',0.3)));
    fallo:=FALSE;
    BEGIN PERFORM guardar_receta(a,mediana,0,'[]'); EXCEPTION WHEN SQLSTATE '40001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Receta concurrente sobrescrita'; END IF;

    r:=crear_pedido_atomico(c,'Calle SQL',NULL,'QR',jsonb_build_array(
        jsonb_build_object('producto_id',mediana,'cantidad',2),jsonb_build_object('producto_id',familiar,'cantidad',1)));
    pedido := (r->'pedido'->>'id')::INTEGER;
    IF (SELECT stock_actual FROM insumos WHERE id=harina)<>9.250
        OR (SELECT stock_actual FROM insumos WHERE id=queso)<>4.4
        OR (SELECT cantidad FROM reservas_insumos WHERE pedido_id=pedido AND insumo_id=harina)<>1 THEN
        RAISE EXCEPTION 'Descuento por receta o tamaño incorrecto';
    END IF;
    SELECT version INTO version_actual FROM insumos WHERE id=harina;
    fallo:=FALSE;
    BEGIN PERFORM guardar_insumo(a,harina,'{"nombre":"Harina SQL","unidad":"kg","stock_actual":100,"stock_minimo":2,"activo":true}',1);
    EXCEPTION WHEN SQLSTATE '40001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Recuento obsoleto sobrescribió una reserva'; END IF;
    fallo:=FALSE;
    BEGIN PERFORM guardar_insumo(a,harina,'{"nombre":"Harina SQL","unidad":"g","stock_actual":9.250,"stock_minimo":2,"activo":true}',version_actual);
    EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Se alteró la unidad histórica'; END IF;

    -- Editar receta después del pedido no debe cambiar las cantidades que se devuelven.
    PERFORM guardar_receta(a,mediana,1,jsonb_build_array(jsonb_build_object('insumo_id',harina,'cantidad',1)));
    PERFORM cambiar_estado_pedido(v,pedido,'CANCELADO');
    PERFORM cambiar_estado_pedido(v,pedido,'CANCELADO');
    IF (SELECT stock_actual FROM insumos WHERE id=harina)<>10.250 OR (SELECT stock_actual FROM insumos WHERE id=queso)<>5 THEN
        RAISE EXCEPTION 'Devolución duplicada o dependiente de receta editada';
    END IF;
    IF EXISTS(SELECT 1 FROM reservas_insumos WHERE pedido_id=pedido AND devuelto_en IS NULL) THEN
        RAISE EXCEPTION 'Reserva cancelada sin devolver';
    END IF;

    -- Si falta un insumo, se revierten incluso los productos y el pedido ya insertados.
    SELECT count(*) INTO antes FROM pedidos;
    UPDATE insumos SET stock_actual=0 WHERE id=queso;
    fallo:=FALSE;
    BEGIN PERFORM crear_pedido_atomico(c,'Fallido',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',familiar,'cantidad',1)));
    EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo OR (SELECT count(*) FROM pedidos)<>antes
        OR (SELECT stock_actual FROM inventario WHERE producto_id=familiar)<>10
        OR (SELECT stock_actual FROM insumos WHERE id=harina)<>10.250 THEN
        RAISE EXCEPTION 'Pedido insuficiente dejó cambios parciales';
    END IF;
    UPDATE insumos SET stock_actual=5 WHERE id=queso;
    UPDATE insumos SET activo=FALSE WHERE id=queso;
    fallo:=FALSE;
    BEGIN PERFORM crear_pedido_atomico(c,'Inactivo',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',familiar,'cantidad',1)));
    EXCEPTION WHEN SQLSTATE 'P0001' THEN fallo:=TRUE; END;
    IF NOT fallo THEN RAISE EXCEPTION 'Se vendió usando un insumo inactivo'; END IF;
    UPDATE insumos SET activo=TRUE WHERE id=queso;

    r:=crear_pedido_atomico(c,'Entregado',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',familiar,'cantidad',1)));
    pedido := (r->'pedido'->>'id')::INTEGER;
    PERFORM cambiar_estado_pedido(v,pedido,'EN_PREPARACION');
    PERFORM cambiar_estado_pedido(v,pedido,'EN_CAMINO');
    PERFORM cambiar_estado_pedido(v,pedido,'ENTREGADO');
    PERFORM cambiar_estado_pedido(v,pedido,'ENTREGADO');
    IF (SELECT stock_actual FROM insumos WHERE id=harina)<>9.750 THEN RAISE EXCEPTION 'Descuento duplicado al entregar'; END IF;
    UPDATE reservas_insumos SET consumido_en='2026-10-25T23:59:59-04:00' WHERE pedido_id=pedido;
    r:=crear_pedido_atomico(c,'Pendiente',NULL,'QR',jsonb_build_array(jsonb_build_object('producto_id',mediana,'cantidad',1)));
    pedido2 := (r->'pedido'->>'id')::INTEGER;
    UPDATE reservas_insumos SET reservado_en='2026-10-19T00:00:00-04:00' WHERE pedido_id=pedido2;
    filas:=reporte_consumo_insumos('2026-10-19T00:00:00-04:00','2026-10-26T00:00:00-04:00');
    SELECT value INTO r FROM jsonb_array_elements(filas) WHERE (value->>'insumo_id')::INTEGER=harina;
    IF (r->>'consumido')::NUMERIC<>0.5 OR (r->>'reservado')::NUMERIC<>1 THEN RAISE EXCEPTION 'Reporte mezcla consumo, reservas o cancelaciones'; END IF;
    UPDATE reservas_insumos SET consumido_en='2026-10-26T00:00:00-04:00' WHERE pedido_id=pedido;
    filas:=reporte_consumo_insumos('2026-10-19T00:00:00-04:00','2026-10-26T00:00:00-04:00');
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(filas) WHERE (value->>'consumido')::NUMERIC<>0) THEN
        RAISE EXCEPTION 'Reporte incluye el lunes siguiente';
    END IF;
    r:=venta_directa(v,jsonb_build_array(jsonb_build_object('producto_id',familiar,'cantidad',1)),'EFECTIVO');
    IF NOT EXISTS(SELECT 1 FROM reservas_insumos WHERE pedido_id=(r->>'pedido_id')::INTEGER AND consumido_en IS NOT NULL) THEN
        RAISE EXCEPTION 'Venta local sin consumo de insumos';
    END IF;
    IF has_table_privilege('anon','public.insumos','SELECT') OR has_table_privilege('authenticated','public.reservas_insumos','SELECT')
       OR has_function_privilege('anon','public.guardar_receta(integer,integer,integer,jsonb)','EXECUTE') THEN
        RAISE EXCEPTION 'Permisos de insumos expuestos';
    END IF;
    RAISE NOTICE 'Insumos, recetas, reservas atómicas, cancelaciones e informe semanal: OK';
END;
$$;
ROLLBACK;
