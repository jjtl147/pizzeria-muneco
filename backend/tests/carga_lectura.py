"""Medición acotada de solicitudes públicas, sin escrituras ni credenciales.

Ejemplo desde la raíz del proyecto:
  backend/venv/bin/python backend/tests/carga_lectura.py \
    --url http://127.0.0.1:5000 --salida resultados_carga.csv
"""

import argparse
import csv
import json
import math
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


RUTAS = ('/api/productos', '/api/categorias')
NIVELES = (1, 5, 10, 20)


def consultar(url, timeout):
    inicio = time.perf_counter()
    try:
        with urlopen(Request(url, headers={'Accept': 'application/json'}), timeout=timeout) as respuesta:
            estado = respuesta.status
            cuerpo = json.load(respuesta)
        valido = estado == 200 and isinstance(cuerpo, dict) and cuerpo.get('status') == 'success'
        return time.perf_counter() - inicio, valido, str(estado)
    except HTTPError as error:
        return time.perf_counter() - inicio, False, str(error.code)
    except (URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError) as error:
        return time.perf_counter() - inicio, False, type(error).__name__


def percentil(valores, porcentaje):
    ordenados = sorted(valores)
    return ordenados[max(0, math.ceil(len(ordenados) * porcentaje) - 1)]


def medir(url, usuarios, repeticiones, timeout):
    barrera = Barrier(usuarios)

    def trabajador(numero):
        barrera.wait()
        return [consultar(url + RUTAS[(numero + vuelta) % len(RUTAS)], timeout)
                for vuelta in range(repeticiones)]

    inicio = time.perf_counter()
    with ThreadPoolExecutor(max_workers=usuarios) as ejecutor:
        grupos = list(ejecutor.map(trabajador, range(usuarios)))
    duracion = time.perf_counter() - inicio
    resultados = [resultado for grupo in grupos for resultado in grupo]
    tiempos = [resultado[0] * 1000 for resultado in resultados]
    errores = [resultado[2] for resultado in resultados if not resultado[1]]
    return {
        'usuarios': usuarios,
        'solicitudes': len(resultados),
        'correctas': len(resultados) - len(errores),
        'errores': len(errores),
        'duracion_s': round(duracion, 2),
        'solicitudes_s': round(len(resultados) / duracion, 2),
        'mediana_ms': round(statistics.median(tiempos), 1),
        'p95_ms': round(percentil(tiempos, 0.95), 1),
        'maximo_ms': round(max(tiempos), 1),
        'tipos_error': ', '.join(f'{tipo}:{errores.count(tipo)}' for tipo in sorted(set(errores))),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', required=True, help='Origen de Flask, sin /api ni barra final.')
    parser.add_argument('--repeticiones', type=int, default=5,
                        help='Solicitudes por usuario en cada nivel (1–20; predeterminado: 5).')
    parser.add_argument('--niveles', type=int, nargs='+', default=list(NIVELES),
                        help='Clientes simultáneos por nivel (1–50; predeterminado: 1 5 10 20).')
    parser.add_argument('--salida', help='Archivo CSV opcional con el resumen.')
    args = parser.parse_args()
    url = args.url.rstrip('/')
    partes = urlsplit(url)
    if partes.scheme not in ('http', 'https') or not partes.netloc or partes.path or partes.query or partes.fragment:
        parser.error('--url debe ser solo el origen HTTP(S), por ejemplo https://mi-api.onrender.com')
    if not 1 <= args.repeticiones <= 20:
        parser.error('--repeticiones debe estar entre 1 y 20')
    if any(not 1 <= nivel <= 50 for nivel in args.niveles):
        parser.error('--niveles admite valores entre 1 y 50')

    print('Comprobando los dos endpoints y calentando el servicio...')
    for ruta in RUTAS:
        tiempo, correcto, estado = consultar(url + ruta, 90)
        print(f'{ruta}: {estado}, {tiempo * 1000:.0f} ms')
        if not correcto:
            parser.exit(1, 'La comprobación inicial falló. Reanuda Supabase y verifica Flask antes de medir carga.\n')

    filas = []
    for usuarios in args.niveles:
        fila = medir(url, usuarios, args.repeticiones, 15)
        filas.append(fila)
        print(f"{usuarios:2} usuarios | {fila['solicitudes']:3} solicitudes | "
              f"{fila['errores']:2} errores | mediana {fila['mediana_ms']:7.1f} ms | "
              f"p95 {fila['p95_ms']:7.1f} ms | {fila['solicitudes_s']:5.1f} sol/s")
        if fila['errores']:
            print('Se detectaron errores; se detiene la prueba:', fila['tipos_error'])
            break

    if args.salida:
        with open(args.salida, 'w', newline='', encoding='utf-8') as archivo:
            escritor = csv.DictWriter(archivo, fieldnames=filas[0].keys())
            escritor.writeheader()
            escritor.writerows(filas)
        print('Resumen guardado en', args.salida)


if __name__ == '__main__':
    main()
