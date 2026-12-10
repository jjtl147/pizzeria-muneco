"""Receptor privado de Telegram para el propietario. Ejecutar en una terminal aparte.

Usa long polling: durante el desarrollo no necesita URL pública ni abrir puertos.
No modifica ventas, pedidos, insumos, recetas ni usuarios.
"""
import argparse
import fcntl
import os
from pathlib import Path
import re
import time

from app import get_supabase_client, herramientas_asistente, mensajes_asistente
from integrations import (consultas_telegram_configuradas, enviar_telegram,
                          identificador_configurado, responder_asistente, telegram_api)

BASE = Path(os.getenv('TELEGRAM_STATE_DIR', Path(__file__).resolve().parent))
AYUDA = ('Soy el asistente de Pizzería Muñeco. Puedes consultar ventas cobradas, inventario de productos, '
         'insumos y consumo semanal. Por ejemplo:\n'
         '• ¿Cuánto vendimos hoy?\n• ¿Qué insumos tienen stock bajo?\n'
         '• ¿Cuál fue el consumo de insumos esta semana?\n'
         'Usa /nueva para limpiar la conversación. Solo puedo consultar información.')


def remitente_autorizado(mensaje):
    if not isinstance(mensaje, dict):
        return False
    chat, remitente = mensaje.get('chat'), mensaje.get('from')
    if not isinstance(chat, dict) or not isinstance(remitente, dict):
        return False
    permitido = identificador_configurado('TELEGRAM_CHAT_ID')
    return (permitido is not None and chat.get('type') == 'private'
            and type(chat.get('id')) is int and type(remitente.get('id')) is int
            and chat['id'] == remitente['id'] == permitido and remitente.get('is_bot') is False)


class BotTelegram:
    def __init__(self):
        self.historial = []
        self.ultima_actividad = 0
        self.ultima_consulta = None
        self.pendiente = None

    def procesar(self, actualizacion):
        mensaje = actualizacion.get('message') if isinstance(actualizacion, dict) else None
        if not remitente_autorizado(mensaje):
            return True  # Ignorar otros remitentes sin consultar datos ni consumir Groq.
        try:
            db = get_supabase_client()
            perfiles = db.table('usuarios').select('id,roles,auth_user_id').eq(
                'id', identificador_configurado('TELEGRAM_ADMIN_ID')).limit(1).execute().data
            permitido = bool(perfiles and 'ADMINISTRADOR' in perfiles[0]['roles'] and perfiles[0].get('auth_user_id'))
        except Exception:
            self.pendiente = None
            return enviar_telegram('No pude verificar los permisos de tu cuenta. Intenta nuevamente más tarde.')
        if not permitido:
            self.historial = []
            self.pendiente = None
            return enviar_telegram('La cuenta vinculada no tiene un perfil de administrador habilitado. Revisa la vinculación del bot.')
        identificador = actualizacion.get('update_id')
        if self.pendiente and self.pendiente['id'] == identificador:
            return self.enviar_pendiente()
        texto = mensaje.get('text')
        if not isinstance(texto, str) or not texto.strip():
            return enviar_telegram('Envía tu consulta como un mensaje de texto.')
        texto = texto.strip()
        comando = texto.split()[0].split('@')[0].lower()
        if comando in ('/start', '/ayuda', '/help'):
            return enviar_telegram(AYUDA)
        if comando in ('/nueva', '/nuevo'):
            self.historial = []
            return enviar_telegram('Conversación reiniciada. ¿Qué información del negocio necesitas?')
        ahora = time.monotonic()
        if ahora - self.ultima_actividad > 1800:
            self.historial = []
        if self.ultima_consulta is not None and ahora - self.ultima_consulta < 3:
            return enviar_telegram('Espera unos segundos antes de enviar otra consulta.')
        self.ultima_actividad = ahora
        historial = self.historial[-4:] + [{'role': 'user', 'content': texto}]
        # Conservar pares completos y un presupuesto de contexto moderado para el plan gratuito.
        while len(historial) > 1 and sum(len(m['content']) for m in historial) > 12000:
            historial = historial[2:]
        try:
            mensajes = mensajes_asistente(historial)
            self.ultima_consulta = ahora
            respuesta = responder_asistente(mensajes, herramientas_asistente(db))
            respuesta = respuesta[:3900]
            nuevo_historial = historial + [{'role': 'assistant', 'content': respuesta}]
        except (ValueError, RuntimeError) as error:
            respuesta = str(error)
            nuevo_historial = None
        except Exception:
            respuesta = 'No pude completar la consulta. Intenta nuevamente más tarde.'
            nuevo_historial = None
        # Si falla únicamente el envío, reusar la respuesta al reintentar, sin otra llamada al modelo.
        self.pendiente = {'id': identificador, 'texto': respuesta, 'historial': nuevo_historial}
        return self.enviar_pendiente()

    def enviar_pendiente(self):
        if not enviar_telegram(self.pendiente['texto']):
            return False
        if self.pendiente['historial'] is not None:
            self.historial = self.pendiente['historial'][-8:]
        self.pendiente = None
        return True


def leer_offset(ruta):
    try:
        valor = ruta.read_text().strip()
    except FileNotFoundError:
        return 0
    if not valor.isascii() or not valor.isdecimal():
        raise RuntimeError('El archivo de seguimiento de Telegram no es válido. Revísalo antes de reiniciar.')
    return int(valor)


def guardar_offset(ruta, offset):
    temporal = ruta.with_name(ruta.name + '.tmp')
    temporal.write_text(str(offset), encoding='utf-8')
    temporal.replace(ruta)


def ruta_offset_bot(ruta, identidad):
    """Separar el seguimiento por bot sin guardar su token en disco."""
    if (not isinstance(identidad, dict) or type(identidad.get('id')) is not int
            or identidad['id'] <= 0):
        raise RuntimeError('Telegram no devolvió un identificador de bot válido.')
    return ruta.with_name(f'{ruta.name}-{identidad["id"]}')


def identificar_chat():
    if not os.getenv('TELEGRAM_BOT_TOKEN', '').strip():
        raise RuntimeError('Guarda primero TELEGRAM_BOT_TOKEN en backend/.env.')
    actualizaciones = telegram_api('getUpdates', {'timeout': 0, 'allowed_updates': ['message'], 'limit': 100})
    chats = set()
    for actualizacion in actualizaciones or []:
        mensaje = actualizacion.get('message') or {}
        chat, usuario = mensaje.get('chat') or {}, mensaje.get('from') or {}
        if chat.get('type') == 'private' and chat.get('id') == usuario.get('id') and usuario.get('is_bot') is False:
            chats.add(chat['id'])
    if not chats:
        print('Abre tu bot en Telegram, pulsa Iniciar y envíale un mensaje. Después repite --identificar.')
    for chat_id in sorted(chats):
        print(f'ID de chat privado recibido: {chat_id}')
    print('Este comando solo identifica chats; no vincula cuentas ni envía respuestas.')


def ejecutar(ruta_offset):
    if not consultas_telegram_configuradas():
        raise RuntimeError('Falta configurar GroqCloud, Telegram o TELEGRAM_ADMIN_ID. Consulta ASISTENTE_TELEGRAM.md.')
    identidad = telegram_api('getMe')
    ruta_offset = ruta_offset_bot(ruta_offset, identidad)
    info = telegram_api('getWebhookInfo')
    if info and info.get('url'):
        raise RuntimeError('El bot tiene un webhook activo. Retíralo antes de usar este receptor por long polling.')
    offset = leer_offset(ruta_offset)
    bot = BotTelegram()
    fallos = 0
    usuario = identidad.get('username')
    nombre = ('@' + usuario if isinstance(usuario, str) and
              re.fullmatch(r'[A-Za-z0-9_]{5,32}', usuario)
              else f'ID {identidad["id"]}')
    print(f'Receptor de Telegram iniciado para {nombre} y el chat privado configurado. Ctrl+C para detener.')
    while True:
        try:
            actualizaciones = telegram_api('getUpdates', {'offset': offset, 'timeout': 25,
                'limit': 20, 'allowed_updates': ['message']}, timeout=35)
        except RuntimeError as error:
            print(f'No se pudo recibir de Telegram: {error} Reintentando en 5 segundos.')
            time.sleep(5)
            continue
        if not isinstance(actualizaciones, list):
            raise RuntimeError('Telegram devolvió una lista de mensajes no válida.')
        for actualizacion in actualizaciones:
            identificador = actualizacion.get('update_id')
            if type(identificador) is not int or identificador < 0:
                raise RuntimeError('Telegram devolvió un identificador de mensaje no válido.')
            if identificador < offset:
                continue
            if not bot.procesar(actualizacion):
                fallos += 1
                if fallos >= 3:
                    raise RuntimeError('No se pudo entregar la respuesta. Revise el bot y reinicie el receptor.')
                time.sleep(5)
                break
            fallos = 0
            offset = identificador + 1
            guardar_offset(ruta_offset, offset)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--identificar', action='store_true', help='Mostrar IDs de chats privados pendientes, sin enviar mensajes.')
    argumentos = parser.parse_args()
    # Evitar dos receptores en esta instalación. No se escribe ningún token en estos archivos.
    with (BASE / '.telegram.lock').open('a') as bloqueo:
        try:
            fcntl.flock(bloqueo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('Ya hay un receptor de Telegram ejecutándose en esta instalación.') from None
        if argumentos.identificar:
            identificar_chat()
        else:
            ejecutar(BASE / '.telegram-offset')


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\nReceptor detenido.')
    except RuntimeError as error:
        raise SystemExit(str(error)) from None
    except Exception:
        raise SystemExit('No se pudo iniciar el receptor. Revise su configuración y los permisos de sus archivos locales.') from None
