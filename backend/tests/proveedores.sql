-- Pruebas transaccionales aisladas; no dejan datos.
BEGIN;
DO $$
DECLARE a INTEGER; c INTEGER; p JSONB; i JSONB; id_insumo INTEGER;
BEGIN
    INSERT INTO usuarios(nombre,email,roles) VALUES('Admin proveedores','proveedores-admin@test.invalid',ARRAY['ADMINISTRADOR']) RETURNING id INTO a;
    INSERT INTO usuarios(nombre,email,roles) VALUES('Cliente proveedores','proveedores-cliente@test.invalid',ARRAY['CLIENTE']) RETURNING id INTO c;
    p:=guardar_proveedor(a,NULL,'{"nombre":"Proveedor prueba","telefono":"123","email":"","direccion":"","activo":true}',NULL);
    IF (p->>'usuario_id')::INTEGER<>a THEN RAISE EXCEPTION 'No se registró responsable'; END IF;
    BEGIN
        PERFORM guardar_proveedor(c,NULL,'{"nombre":"Intruso","activo":true}',NULL);
        RAISE EXCEPTION 'Cliente pudo gestionar proveedores' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    i:=guardar_insumo(a,NULL,jsonb_build_object('nombre','Insumo proveedor prueba','unidad','kg','stock_actual',5,'stock_minimo',1,'activo',true,'proveedor_id',p->'id'),NULL);
    id_insumo:=(i->>'id')::INTEGER;
    IF (i->>'proveedor_id')::INTEGER<>(p->>'id')::INTEGER THEN RAISE EXCEPTION 'Vínculo perdido'; END IF;
    p:=guardar_proveedor(a,(p->>'id')::INTEGER,p||'{"activo":false}',1);
    BEGIN
        PERFORM guardar_proveedor(a,(p->>'id')::INTEGER,p,1);
        RAISE EXCEPTION 'Versión obsoleta aceptada' USING ERRCODE='XX000';
    EXCEPTION WHEN serialization_failure THEN NULL; END;
    -- Mantener un proveedor desactivado existente y conservar relación si el cliente omite el campo.
    i:=guardar_insumo(a,id_insumo,i,(i->>'version')::INTEGER);
    i:=guardar_insumo(a,id_insumo,i-'proveedor_id',(i->>'version')::INTEGER);
    IF i->>'proveedor_id' IS NULL THEN RAISE EXCEPTION 'Se borró relación omitida'; END IF;
    BEGIN
        PERFORM guardar_insumo(a,NULL,i||'{"nombre":"Otro insumo"}',NULL);
        RAISE EXCEPTION 'Se permitió asignar proveedor inactivo nuevo' USING ERRCODE='XX000';
    EXCEPTION WHEN raise_exception THEN NULL; END;
    i:=guardar_insumo(a,id_insumo,i||'{"proveedor_id":null}',(i->>'version')::INTEGER);
    IF i->>'proveedor_id' IS NOT NULL THEN RAISE EXCEPTION 'No se retiró relación'; END IF;
    IF has_table_privilege('anon','proveedores','SELECT') OR
       has_function_privilege('authenticated','guardar_proveedor(integer,integer,jsonb,integer)','EXECUTE') THEN
        RAISE EXCEPTION 'Privilegios públicos indebidos';
    END IF;
END $$;
ROLLBACK;
