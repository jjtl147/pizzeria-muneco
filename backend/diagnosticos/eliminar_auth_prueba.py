"""Retira la identidad Auth de prueba después de ejecutar limpiar_datos_prueba.sql.

Desde la raíz:
  backend/venv/bin/python backend/diagnosticos/eliminar_auth_prueba.py /tmp/respaldo-muneco-despliegue-2

El script valida primero que solo exista el perfil administrador ID 10.
"""

import argparse
import json
import os
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("respaldo", type=Path)
    parser.add_argument("--aplicar", action="store_true", help="eliminar la identidad de prueba")
    args = parser.parse_args()
    respaldo = args.respaldo.resolve()
    usuarios = json.loads((respaldo / "usuarios.json").read_text())
    anterior = {usuario["id"]: usuario for usuario in usuarios}
    if set(anterior) != {2, 3, 10, 16} or not anterior[10].get("auth_user_id"):
        raise SystemExit("El respaldo no corresponde a los perfiles esperados. Cancelado.")
    auth_prueba = anterior[16].get("auth_user_id")
    if not auth_prueba or auth_prueba == anterior[10]["auth_user_id"]:
        raise SystemExit("No se pudo identificar de forma segura la identidad de prueba.")

    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    url, clave = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_KEY")
    if not url or not clave:
        raise SystemExit("Faltan SUPABASE_URL o SUPABASE_KEY en backend/.env")
    cliente = create_client(url, clave)
    actuales = cliente.table("usuarios").select("id,auth_user_id,roles").execute().data or []
    if len(actuales) != 1 or actuales[0]["id"] != 10 or \
            actuales[0]["auth_user_id"] != anterior[10]["auth_user_id"] or \
            "ADMINISTRADOR" not in actuales[0]["roles"]:
        raise SystemExit("La limpieza SQL no terminó o el administrador cambió. Cancelado.")

    identidades = cliente.auth.admin.list_users(page=1, per_page=100)
    ids = {str(usuario.id) for usuario in identidades}
    if str(anterior[10]["auth_user_id"]) not in ids:
        raise SystemExit("La identidad Auth del administrador no aparece. Cancelado.")
    if auth_prueba not in ids:
        print("La identidad de prueba ya no existe. No hay nada que borrar.")
        return
    if not args.aplicar:
        print("Comprobación correcta: queda una identidad Auth de prueba por eliminar.")
        print("Para completar este paso, repetir con --aplicar.")
        return
    cliente.auth.admin.delete_user(auth_prueba)
    print("Identidad Auth de prueba eliminada; el administrador permanece intacto.")


if __name__ == "__main__":
    main()
