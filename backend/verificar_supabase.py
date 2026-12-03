"""Diagnóstico de solo lectura previo a la aceptación en Supabase.

Desde backend/: venv/bin/python verificar_supabase.py
No imprime credenciales ni datos personales y no modifica registros.
"""
import argparse
import base64
import os
import sys
import uuid

import httpx
from postgrest.exceptions import APIError
from supabase import ClientOptions, create_client

import app


def probar_storage(db):
    """Sube y retira una imagen temporal; nunca modifica productos."""
    ruta = f'verificacion/{uuid.uuid4().hex}.png'
    imagen = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')
    bucket = db.storage.from_('productos')
    subido = False
    try:
        bucket.upload(ruta, imagen, {'content-type': 'image/png', 'upsert': 'false'})
        subido = True
        respuesta = httpx.get(bucket.get_public_url(ruta), timeout=15)
        respuesta.raise_for_status()
        if respuesta.content != imagen:
            raise RuntimeError('El contenido recuperado difiere de la imagen subida.')
        print('OK Storage real: imagen PNG subida y recuperada por URL pública.')
    finally:
        if subido:
            bucket.remove([ruta])
            print('OK Storage real: imagen temporal eliminada; no se modificaron productos.')


def verificar(probar_imagen=False):
    url = os.getenv('SUPABASE_URL', '').strip().split('/rest/v1')[0].rstrip('/')
    key = os.getenv('SUPABASE_KEY', '').strip()
    if not url or not key or 'tu-proyecto' in url:
        print('ERROR: configure SUPABASE_URL y SUPABASE_KEY en backend/.env.')
        return 1
    db = create_client(url, key, options=ClientOptions(
        postgrest_client_timeout=httpx.Timeout(10.0),
        auto_refresh_token=False, persist_session=False,
    ))
    tablas = {
        'categorias': 'id,nombre,activo',
        'productos': 'id,tamano,precio,activo,receta_version,especial',
        'inventario': 'producto_id,stock_actual,stock_minimo',
        'usuarios': 'id,roles,auth_user_id',
        'pedidos': 'id,estado,stock_descontado,insumos_reservados',
        'detalle_pedidos': 'id,pedido_id,nombre_producto,tamano,sabores,receta_especial',
        'ventas': 'id,pedido_id,vendedor_id,metodo_pago',
        'historial_estados': 'id,pedido_id,estado_anterior,estado_nuevo',
        'insumos': 'id,nombre,unidad,stock_actual,stock_minimo,activo,version,proveedor_id',
        'receta_insumos': 'producto_id,insumo_id,cantidad,es_base',
        'reservas_insumos': 'pedido_id,insumo_id,cantidad,reservado_en,consumido_en,devuelto_en',
        'proveedores': 'id,nombre,telefono,email,direccion,activo,usuario_id,version,actualizado_en',
        'notas_venta': 'id,numero,venta_id,usuario_id,emitida_en,datos',
    }
    errores = 0
    for tabla, campos in tablas.items():
        try:
            resultado = db.table(tabla).select(campos, count='exact', head=True).execute()
            print(f'OK {tabla}: {resultado.count} registros; columnas requeridas accesibles.')
        except APIError as error:
            # No imprimir el mensaje del proveedor: podría contener datos privados.
            print(f'ERROR {tabla}: código {error.code}; revise esquema y permisos de la clave.')
            errores += 1
    if errores:
        return 1
    try:
        db.table('pedidos').select('observaciones').limit(0).execute()
        print('OK 010: pedidos.observaciones accesible.')
    except APIError:
        print('PENDIENTE 010: aplique migrations/010_observaciones_pedido.sql antes de usar esta versión.')
        errores += 1
    for rol in sorted(app.ROLES):
        resultado = db.table('usuarios').select('id', count='exact', head=True).contains('roles', [rol]).execute()
        print(f'Cuentas con {rol}: {resultado.count}')
    pendientes = db.table('pedidos').select('id', count='exact').is_(
        'stock_descontado', 'null').in_('estado', [
            'PENDIENTE', 'EN_PREPARACION', 'EN_CAMINO',
        ]).order('id').limit(50).execute()
    print(f'Pedidos no terminales por conciliar: {pendientes.count}')
    if pendientes.data:
        print('IDs (hasta 50):', ', '.join(str(p['id']) for p in pendientes.data))
        print('Revise las evidencias de stock antes de asignar stock_descontado.')
    identidades = db.table('usuarios').select('id', count='exact', head=True).is_('auth_user_id', 'null').execute()
    print(f'Perfiles sin vincular a Supabase Auth: {identidades.count}')
    # GET conserva el código PostgreSQL del error; HEAD puede devolver solo 400.
    # limit(0) comprueba el esquema sin descargar perfiles.
    try:
        db.table('usuarios').select('rol').limit(0).execute()
        print('PENDIENTE 005: la columna heredada usuarios.rol todavía existe.')
    except APIError as error:
        if error.code == '42703':
            print('OK 005: usuarios.rol ausente y usuarios.roles accesible.')
        else:
            print(f'AVISO 005: no se pudo determinar el estado; código {error.code}.')
    try:
        bucket = db.storage.get_bucket('productos')
        print(f'Storage productos: público={bucket.public}; límite={bucket.file_size_limit} bytes; '
              f'formatos={bucket.allowed_mime_types}.')
    except Exception:
        print('AVISO Storage: no se pudo consultar el bucket productos.')
    if probar_imagen:
        try:
            probar_storage(db)
        except Exception:
            print('ERROR Storage: no se pudo completar la prueba de imagen temporal o su limpieza.')
            errores += 1
    print('Diagnóstico de lectura terminado. La compra, los cobros y los permisos aún requieren aceptación.')
    try:
        config = app.configuracion_captcha()
        print('CAPTCHA: ' + ('configurado; requiere prueba con el dominio real.' if config['habilitado'] else
                            'sin claves; pendiente activación para producción.'))
    except app.CaptchaError:
        print('ERROR CAPTCHA: configuración incompleta.')
        errores += 1
    return 1 if errores else 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--probar-storage', action='store_true',
                        help='Subir, recuperar y eliminar una imagen temporal, sin modificar productos.')
    args = parser.parse_args()
    try:
        sys.exit(verificar(args.probar_storage))
    except (httpx.HTTPError, APIError):
        print('ERROR: no se pudo completar la consulta. Revise red, estado del proyecto y credenciales.')
        sys.exit(1)
