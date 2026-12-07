-- Limpieza de datos de demostración para una sola pizzería.
-- Ejecutar en Supabase SQL Editor solo después de guardar un respaldo.
-- Conserva el esquema, las migraciones, el bucket y el usuario administrador ID 10.
-- Si algún conteo cambió desde la revisión, toda la transacción se cancela.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.notas_venta, public.ventas, public.historial_estados,
    public.reservas_insumos, public.detalle_pedidos, public.pedidos,
    public.receta_insumos, public.inventario, public.productos,
    public.insumos, public.proveedores, public.categorias,
    public.cupones, public.usuarios IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE r RECORD; v_actual BIGINT;
BEGIN
    IF (SELECT array_agg(id ORDER BY id) FROM public.usuarios)
        IS DISTINCT FROM ARRAY[2,3,10,16]::INTEGER[]
        OR NOT EXISTS (
            SELECT 1 FROM public.usuarios
            WHERE id = 10 AND auth_user_id IS NOT NULL
              AND 'ADMINISTRADOR' = ANY(roles)
        ) THEN
        RAISE EXCEPTION 'Los usuarios cambiaron o jhamil ya no es administrador. No se borró nada.';
    END IF;

    FOR r IN SELECT * FROM (VALUES
        ('categorias', 3), ('productos', 9), ('inventario', 9),
        ('pedidos', 12), ('detalle_pedidos', 12), ('ventas', 3),
        ('historial_estados', 19), ('insumos', 1), ('receta_insumos', 4),
        ('reservas_insumos', 5), ('proveedores', 1), ('notas_venta', 1),
        ('cupones', 0)
    ) AS esperado(tabla, cantidad) LOOP
        EXECUTE format('SELECT count(*) FROM public.%I', r.tabla) INTO v_actual;
        IF v_actual <> r.cantidad THEN
            RAISE EXCEPTION 'La tabla % cambió: se esperaban % filas y hay %. No se borró nada.',
                r.tabla, r.cantidad, v_actual;
        END IF;
    END LOOP;
END;
$$;

DELETE FROM public.notas_venta;
DELETE FROM public.ventas;
DELETE FROM public.historial_estados;
DELETE FROM public.reservas_insumos;
DELETE FROM public.detalle_pedidos;
DELETE FROM public.pedidos;
DELETE FROM public.receta_insumos;
DELETE FROM public.inventario;
DELETE FROM public.productos;
DELETE FROM public.insumos;
DELETE FROM public.proveedores;
DELETE FROM public.categorias;
DELETE FROM public.cupones;
DELETE FROM public.usuarios WHERE id <> 10;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.usuarios) <> 1
        OR NOT EXISTS (SELECT 1 FROM public.usuarios
                       WHERE id = 10 AND 'ADMINISTRADOR' = ANY(roles)) THEN
        RAISE EXCEPTION 'La comprobación final del administrador falló.';
    END IF;
END;
$$;
COMMIT;

-- Paso posterior separado: eliminar la identidad Auth de la cuenta de prueba ID 16
-- mediante Supabase Auth Admin API y los archivos de prueba mediante Storage API.
-- Nunca borrar auth.users ni storage.objects directamente con SQL.
