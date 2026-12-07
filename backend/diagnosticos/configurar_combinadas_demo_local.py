"""LEGADO (hasta migración 013): configura recetas base de Combinada en el demo.

Por defecto comprueba y muestra el plan. Con --apply guarda un respaldo privado en
/tmp y actualiza las recetas mediante la RPC guardar_receta, que controla versiones.
No modifica usuarios, ventas ni pedidos históricos.

Desde la migración 014 no se necesita ejecutar este script: la Combinada calcula
el consumo directamente desde las recetas completas de los sabores elegidos.
"""

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values
from supabase import create_client


RAIZ = Path(__file__).resolve().parents[2]
CONFIG = {
    'familiar': {'especial': 122, 'base': {'Harina': 270, 'Queso mozzarella': 195, 'Salsa de tomate': 120}},
    'jumbo': {'especial': 123, 'base': {'Harina': 504, 'Queso mozzarella': 364, 'Salsa de tomate': 224}},
}


def comprobar(db):
    administradores = db.table('usuarios').select('id,roles').eq('id', 10).execute().data or []
    if len(administradores) != 1 or 'ADMINISTRADOR' not in (administradores[0]['roles'] or []):
        raise RuntimeError('El usuario #10 ya no es administrador del proyecto demo.')
    especiales = db.table('productos').select('id,nombre,tamano,especial,receta_version').in_(
        'id', [122, 123]).execute().data or []
    if len(especiales) != 2:
        raise RuntimeError('No se encontraron las dos pizzas Combinada esperadas.')
    ids = []
    grupos = {}
    for tamano, esperado in CONFIG.items():
        producto = next((p for p in especiales if p['id'] == esperado['especial']), None)
        if not producto or producto['nombre'] != 'Combinada' or str(producto['tamano']).lower() != tamano:
            raise RuntimeError(f'La Combinada {tamano} no coincide con el proyecto de demostración.')
        config = producto['especial'] or {}
        sabores = config.get('sabores') or []
        if config.get('regla_precio') != 'PROMEDIO' or config.get('cantidades') != [2] or len(sabores) != 14:
            raise RuntimeError(f'La configuración de la Combinada {tamano} cambió; revisa antes de aplicar.')
        if len(set(sabores)) != 14:
            raise RuntimeError(f'Hay sabores repetidos en la Combinada {tamano}.')
        grupos[tamano] = {'especial': producto, 'sabores': sabores}
        ids.extend([producto['id'], *sabores])
    if len(set(ids)) != 30:
        raise RuntimeError('Las combinadas comparten productos o tienen IDs repetidos.')
    productos = db.table('productos').select('id,nombre,tamano,especial,receta_version,activo').in_(
        'id', ids).execute().data or []
    por_id = {p['id']: p for p in productos}
    if len(por_id) != 30:
        raise RuntimeError('Falta alguno de los sabores configurados.')
    insumos = db.table('insumos').select('id,nombre,activo').execute().data or []
    insumos_por_id = {i['id']: i for i in insumos}
    recetas = db.table('receta_insumos').select('producto_id,insumo_id,cantidad,es_base').in_(
        'producto_id', ids).execute().data or []
    por_producto = {pid: [] for pid in ids}
    for fila in recetas:
        por_producto[fila['producto_id']].append(fila)
    cambios = []
    for tamano, grupo in grupos.items():
        base = CONFIG[tamano]['base']
        receta_base = None
        for pid in grupo['sabores']:
            producto = por_id[pid]
            if (not producto['activo'] or producto['especial'] is not None
                    or str(producto['tamano']).lower() != tamano):
                raise RuntimeError(f'El sabor #{pid} dejó de ser una pizza normal activa de tamaño {tamano}.')
            filas = por_producto[pid]
            nombres = [insumos_por_id.get(f['insumo_id'], {}).get('nombre') for f in filas]
            if len(nombres) != len(set(nombres)) or not set(base).issubset(nombres) or len(filas) < 4:
                raise RuntimeError(f'La receta del sabor #{pid} está incompleta o duplicada.')
            for fila in filas:
                insumo = insumos_por_id.get(fila['insumo_id'])
                if not insumo or not insumo['activo']:
                    raise RuntimeError(f'La receta del sabor #{pid} usa un insumo inactivo.')
                nombre = insumo['nombre']
                if nombre in base and float(fila['cantidad']) != base[nombre]:
                    raise RuntimeError(f'La cantidad de {nombre} cambió en el sabor #{pid}.')
                if nombre not in base and fila['es_base']:
                    raise RuntimeError(f'El sabor #{pid} ya tiene otro ingrediente marcado como base.')
            if receta_base is None:
                receta_base = [f for f in filas if insumos_por_id[f['insumo_id']]['nombre'] in base]
            nuevos = [{'insumo_id': f['insumo_id'], 'cantidad': f['cantidad'],
                       'es_base': insumos_por_id[f['insumo_id']]['nombre'] in base} for f in filas]
            if any(f['es_base'] != n['es_base'] for f, n in zip(filas, nuevos)):
                cambios.append((pid, producto['receta_version'], nuevos))
        especial = grupo['especial']
        existentes = por_producto[especial['id']]
        nuevos = [{'insumo_id': f['insumo_id'], 'cantidad': f['cantidad'], 'es_base': False}
                  for f in receta_base]
        actuales = sorted((f['insumo_id'], float(f['cantidad']), f['es_base']) for f in existentes)
        esperados = sorted((f['insumo_id'], float(f['cantidad']), f['es_base']) for f in nuevos)
        if actuales and actuales != esperados:
            raise RuntimeError(f'La receta de la Combinada {tamano} ya tiene otros insumos.')
        if not actuales:
            cambios.append((especial['id'], especial['receta_version'], nuevos))
    return cambios, {'productos': productos, 'recetas': recetas, 'insumos': insumos,
                     'fecha': datetime.now(timezone.utc).isoformat()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Guardar las recetas en el proyecto demo local')
    args = parser.parse_args()
    env = dotenv_values(RAIZ / 'backend/.env')
    url, clave = env.get('SUPABASE_URL'), env.get('SUPABASE_KEY')
    if not url or not clave or urlparse(url).hostname != 'ovrtooifzkiizzjpgeii.supabase.co':
        raise SystemExit('La URL no es la del proyecto de demostración antiguo. No se modificó nada.')
    db = create_client(url, clave)
    cambios, respaldo = comprobar(db)
    print(f'Proyecto demo verificado. Recetas a actualizar: {len(cambios)} (28 sabores y 2 combinadas como máximo).')
    if not args.apply:
        print('Solo comprobación; usa --apply para guardar.')
        return
    if not cambios:
        print('Las recetas ya están configuradas.')
        return
    carpeta = Path('/tmp/muneco-verificacion')
    carpeta.mkdir(mode=0o700, parents=True, exist_ok=True)
    ruta = carpeta / f'recetas_antes_combinadas_{datetime.now(timezone.utc):%Y%m%d_%H%M%S}.json'
    descriptor = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, 'w', encoding='utf-8') as archivo:
        json.dump(respaldo, archivo, ensure_ascii=False, indent=2)
    print(f'Respaldo privado: {ruta}')
    for indice, (pid, version, items) in enumerate(cambios, 1):
        db.rpc('guardar_receta', {'p_actor': 10, 'p_producto': pid, 'p_version': version,
                                  'p_items': items}).execute()
        print(f'Receta {indice}/{len(cambios)} guardada: producto #{pid}')
    restantes, _ = comprobar(db)
    if restantes:
        raise RuntimeError(f'Quedaron {len(restantes)} recetas pendientes; ejecuta de nuevo --apply.')
    print('Verificado: 28 sabores con base común y 2 combinadas con receta base.')


if __name__ == '__main__':
    main()
