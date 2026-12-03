BEGIN;
DO $$
DECLARE a INTEGER; v INTEGER; ajeno INTEGER; c INTEGER; p INTEGER; venta INTEGER;
    r JSONB; n JSONB; reimpresa JSONB; stock INTEGER;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Admin nota','nota-admin@test.invalid',ARRAY['ADMINISTRADOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Vendedor nota','nota-vendedor@test.invalid',ARRAY['VENDEDOR']) RETURNING id INTO v;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Otro vendedor','nota-otro@test.invalid',ARRAY['VENDEDOR']) RETURNING id INTO ajeno;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente nota','nota-cliente@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    r:=crear_producto_con_inventario('{"nombre":"Pizza nota SQL","precio":25,"tamano":"Grande"}',10);p:=(r->>'id')::INTEGER;
    r:=venta_directa(v,jsonb_build_array(jsonb_build_object('producto_id',p,'cantidad',2)),'QR');
    venta:=(r->'venta'->>'id')::INTEGER;
    SELECT stock_actual INTO stock FROM inventario WHERE producto_id=p;
    n:=generar_nota_venta(v,venta);
    IF n->>'numero' NOT LIKE 'NV-%' OR (n->'datos'->>'total')::NUMERIC<>50 OR
       n->'datos'->'items'->0->>'nombre'<>'Pizza nota SQL' THEN RAISE EXCEPTION 'Nota incorrecta'; END IF;
    UPDATE productos SET nombre='Nombre modificado',precio=99 WHERE id=p;
    reimpresa:=generar_nota_venta(a,venta);
    IF reimpresa IS DISTINCT FROM n OR (SELECT count(*) FROM notas_venta WHERE venta_id=venta)<>1 THEN
        RAISE EXCEPTION 'Se duplicó o cambió la nota';
    END IF;
    IF (SELECT stock_actual FROM inventario WHERE producto_id=p)<>stock THEN RAISE EXCEPTION 'Emitir nota modificó stock'; END IF;
    BEGIN
        PERFORM generar_nota_venta(ajeno,venta);
        RAISE EXCEPTION 'Otro vendedor accedió a nota' USING ERRCODE='XX000';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
        PERFORM generar_nota_venta(c,venta);
        RAISE EXCEPTION 'Cliente accedió a nota' USING ERRCODE='XX000';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
        PERFORM generar_nota_venta(a,2147483647);
        RAISE EXCEPTION 'Venta inexistente aceptada' USING ERRCODE='XX000';
    EXCEPTION WHEN no_data_found THEN NULL; END;
    IF has_table_privilege('anon','notas_venta','SELECT') OR
       has_function_privilege('authenticated','generar_nota_venta(integer,integer)','EXECUTE') THEN
        RAISE EXCEPTION 'Permisos públicos indebidos';
    END IF;
END $$;
ROLLBACK;
