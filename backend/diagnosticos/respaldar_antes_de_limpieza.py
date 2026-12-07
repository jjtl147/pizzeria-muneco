"""Respaldo local de los datos de prueba antes de limpiar Supabase.

Ejemplo desde la raíz: backend/venv/bin/python backend/diagnosticos/respaldar_antes_de_limpieza.py /tmp/respaldo-muneco
No modifica datos remotos. El directorio creado es privado (0700).
"""

import argparse
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client


TABLAS = (
    "categorias", "productos", "inventario", "usuarios", "pedidos",
    "detalle_pedidos", "ventas", "historial_estados", "insumos",
    "receta_insumos", "reservas_insumos", "proveedores", "notas_venta", "cupones",
)


def escribir_privado(ruta: Path, contenido: bytes) -> None:
    fd = os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as archivo:
        archivo.write(contenido)


def objetos(bucket, prefijo=""):
    desplazamiento = 0
    while True:
        lote = bucket.list(prefijo, {"limit": 100, "offset": desplazamiento})
        for elemento in lote:
            nombre = elemento["name"]
            if nombre in (".", "..") or "/" in nombre or "\\" in nombre:
                raise RuntimeError("Nombre de archivo inesperado en Storage")
            ruta = f"{prefijo}/{nombre}" if prefijo else nombre
            if elemento.get("id") is None:
                yield from objetos(bucket, ruta)
            else:
                yield ruta
        if len(lote) < 100:
            break
        desplazamiento += len(lote)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directorio", type=Path)
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    url, clave = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_KEY")
    if not url or not clave:
        raise SystemExit("Faltan SUPABASE_URL o SUPABASE_KEY en backend/.env")
    destino = args.directorio.resolve()
    destino.mkdir(mode=0o700, parents=False, exist_ok=False)
    cliente = create_client(url, clave)
    resumen = {}
    for tabla in TABLAS:
        filas = []
        for inicio in range(0, 100000, 1000):
            lote = cliente.table(tabla).select("*").range(inicio, inicio + 999).execute().data or []
            filas.extend(lote)
            if len(lote) < 1000:
                break
        else:
            raise RuntimeError(f"La tabla {tabla} supera el máximo previsto para el respaldo")
        escribir_privado(destino / f"{tabla}.json", json.dumps(filas, ensure_ascii=False, indent=2).encode())
        resumen[tabla] = len(filas)

    # La exportación de Auth registra identificadores y correo; Supabase no exporta contraseñas.
    identidades = []
    for pagina in range(1, 100):
        lote = cliente.auth.admin.list_users(page=pagina, per_page=100)
        identidades.extend({"id": str(u.id), "email": u.email} for u in lote)
        if len(lote) < 100:
            break
    escribir_privado(destino / "auth_identidades.json",
                    json.dumps(identidades, ensure_ascii=False, indent=2).encode())

    bucket = cliente.storage.from_("productos")
    rutas = list(objetos(bucket))
    for ruta in rutas:
        salida = destino / "storage_productos" / ruta
        salida.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        escribir_privado(salida, bucket.download(ruta))
    escribir_privado(destino / "resumen.json",
                    json.dumps({"tablas": resumen, "auth": len(identidades),
                                "imagenes": rutas}, ensure_ascii=False, indent=2).encode())
    print("Respaldo terminado:", destino)
    print("Filas por tabla:", resumen)
    print("Identidades Auth:", len(identidades), "| Archivos Storage:", len(rutas))
    print("El respaldo contiene datos personales: consérvelo privado y no lo suba a Git.")


if __name__ == "__main__":
    main()
