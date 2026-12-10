import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

import telegram_bot


def mensaje(texto='¿Cuánto vendimos hoy?', usuario=123, chat=123, tipo='private', update_id=10):
    return {'update_id': update_id, 'message': {'text': texto, 'chat': {'id': chat, 'type': tipo},
            'from': {'id': usuario, 'is_bot': False}}}


class TelegramBotTests(unittest.TestCase):
    def setUp(self):
        self.perfil = {'id': 7, 'roles': ['ADMINISTRADOR'], 'auth_user_id': 'auth-uuid'}
        self.db = MagicMock()
        self.consulta = MagicMock()
        for metodo in ('select', 'eq', 'limit'):
            getattr(self.consulta, metodo).return_value = self.consulta
        self.consulta.execute.side_effect = lambda: SimpleNamespace(data=[self.perfil])
        self.db.table.return_value = self.consulta
        cambios = [patch.dict(os.environ, {'TELEGRAM_ENABLED': '1', 'TELEGRAM_BOT_TOKEN': 'falso',
                       'TELEGRAM_CHAT_ID': '123', 'TELEGRAM_ADMIN_ID': '7', 'ASSISTANT_ENABLED': '1',
                       'GROQ_API_KEY': 'falsa', 'GROQ_MODEL': 'modelo-prueba'}),
                   patch('telegram_bot.get_supabase_client', return_value=self.db),
                   patch('telegram_bot.enviar_telegram', return_value=True),
                   patch('telegram_bot.responder_asistente', return_value='Ventas verificadas: 42')]
        for cambio in cambios:
            cambio.start()
            self.addCleanup(cambio.stop)
        self.bot = telegram_bot.BotTelegram()

    def test_solo_remitente_y_chat_privado_autorizados(self):
        for entrada in (mensaje(usuario=456), mensaje(chat=456), mensaje(tipo='group'),
                        {'update_id': 2}, {'message': {'chat': 'incorrecto'}}, mensaje(usuario=True, chat=True)):
            self.assertTrue(self.bot.procesar(entrada))
        telegram_bot.get_supabase_client.assert_not_called()
        telegram_bot.responder_asistente.assert_not_called()
        telegram_bot.enviar_telegram.assert_not_called()

    def test_perfil_vigente_y_herramientas_compartidas(self):
        self.assertTrue(self.bot.procesar(mensaje()))
        self.consulta.eq.assert_called_once_with('id', 7)
        historial, herramientas = telegram_bot.responder_asistente.call_args.args
        self.assertEqual(historial[-1]['content'], '¿Cuánto vendimos hoy?')
        self.assertIn('consultar_insumos', herramientas)
        self.assertIn('consultar_consumo_insumos', herramientas)
        self.assertNotIn('guardar_insumo', herramientas)
        telegram_bot.enviar_telegram.assert_called_once_with('Ventas verificadas: 42')
        self.assertEqual(len(self.bot.historial), 2)

    def test_revocacion_y_perfil_no_vinculado_bloquean_el_acceso(self):
        for cambios in ({'roles': ['CLIENTE']}, {'roles': ['VENDEDOR']}, {'auth_user_id': None}):
            original = dict(self.perfil)
            self.perfil.update(cambios)
            self.bot.historial = [{'role': 'user', 'content': 'Dato anterior'}]
            self.assertTrue(self.bot.procesar(mensaje()))
            self.assertEqual(self.bot.historial, [])
            self.perfil.clear()
            self.perfil.update(original)
        telegram_bot.responder_asistente.assert_not_called()

    def test_fallo_de_permisos_no_filtra_excepcion(self):
        self.consulta.execute.side_effect = RuntimeError('secreto-db')
        self.assertTrue(self.bot.procesar(mensaje()))
        telegram_bot.responder_asistente.assert_not_called()
        self.assertNotIn('secreto-db', telegram_bot.enviar_telegram.call_args.args[0])

    def test_comandos_no_consultan_el_modelo(self):
        self.assertTrue(self.bot.procesar(mensaje('/start')))
        self.bot.historial = [{'role': 'user', 'content': 'Anterior'}]
        self.assertTrue(self.bot.procesar(mensaje('/nueva')))
        self.assertEqual(self.bot.historial, [])
        telegram_bot.responder_asistente.assert_not_called()

    def test_reintentar_envio_no_repite_llamada_a_groq(self):
        telegram_bot.enviar_telegram.side_effect = [False, True]
        entrada = mensaje()
        self.assertFalse(self.bot.procesar(entrada))
        self.assertEqual(self.bot.historial, [])
        self.assertTrue(self.bot.procesar(entrada))
        telegram_bot.responder_asistente.assert_called_once()
        self.assertEqual(len(self.bot.historial), 2)

    def test_limite_entre_preguntas_y_longitud(self):
        self.assertTrue(self.bot.procesar(mensaje('x' * 2001)))
        telegram_bot.responder_asistente.assert_not_called()
        with patch('telegram_bot.time.monotonic', return_value=100):
            self.assertTrue(self.bot.procesar(mensaje(update_id=11)))
            self.assertTrue(self.bot.procesar(mensaje('Otra pregunta', update_id=12)))
        telegram_bot.responder_asistente.assert_called_once()
        self.assertIn('Espera unos segundos', telegram_bot.enviar_telegram.call_args.args[0])

    def test_contexto_caduca_y_errores_no_se_guardan_como_respuestas(self):
        self.bot.historial = [{'role': 'user', 'content': 'Anterior'}, {'role': 'assistant', 'content': 'Dato anterior'}]
        self.bot.ultima_actividad = 1
        telegram_bot.responder_asistente.side_effect = RuntimeError('Se alcanzó el límite de consultas de GroqCloud.')
        with patch('telegram_bot.time.monotonic', return_value=1900):
            self.assertTrue(self.bot.procesar(mensaje()))
        self.assertEqual(len(telegram_bot.responder_asistente.call_args.args[0]), 1)
        self.assertEqual(self.bot.historial, [])

    def test_offset_persistente_y_configuracion_obligatoria(self):
        with TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / 'offset'
            self.assertEqual(telegram_bot.leer_offset(ruta), 0)
            telegram_bot.guardar_offset(ruta, 42)
            self.assertEqual(telegram_bot.leer_offset(ruta), 42)
            ruta.write_text('incorrecto')
            with self.assertRaises(RuntimeError):
                telegram_bot.leer_offset(ruta)
        with patch.dict(os.environ, {'GROQ_API_KEY': ''}), patch('telegram_bot.telegram_api') as api:
            with self.assertRaisesRegex(RuntimeError, 'Falta configurar'):
                telegram_bot.ejecutar(Path('/tmp/no-usado'))
            api.assert_not_called()

    def test_receptor_confirma_offset_solo_despues_de_procesar(self):
        with TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / 'offset'
            ruta_bot = telegram_bot.ruta_offset_bot(ruta, {'id': 99})
            telegram_bot.guardar_offset(ruta_bot, 42)
            with patch('telegram_bot.telegram_api') as api, patch('telegram_bot.BotTelegram') as clase:
                api.side_effect = [{'id': 99, 'username': 'Prueba_bot'}, {},
                                   [mensaje(update_id=41), mensaje(update_id=42)], KeyboardInterrupt()]
                clase.return_value.procesar.return_value = True
                with self.assertRaises(KeyboardInterrupt):
                    telegram_bot.ejecutar(ruta)
                clase.return_value.procesar.assert_called_once_with(mensaje(update_id=42))
                self.assertEqual(telegram_bot.leer_offset(ruta_bot), 43)
                self.assertEqual(api.call_args_list[-1].args[1]['offset'], 43)

    def test_cambiar_bot_no_hereda_offset_ni_reprocesa_el_anterior(self):
        with TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / 'offset'
            ruta_viejo = telegram_bot.ruta_offset_bot(ruta, {'id': 101})
            ruta_nuevo = telegram_bot.ruta_offset_bot(ruta, {'id': 202})
            telegram_bot.guardar_offset(ruta, 999)  # Formato anterior compartido.
            telegram_bot.guardar_offset(ruta_viejo, 700)
            with patch('telegram_bot.telegram_api') as api, patch('telegram_bot.BotTelegram') as clase:
                api.side_effect = [{'id': 202, 'username': 'Nuevo_bot'}, {},
                                   [mensaje(update_id=1)], KeyboardInterrupt()]
                clase.return_value.procesar.return_value = True
                with self.assertRaises(KeyboardInterrupt):
                    telegram_bot.ejecutar(ruta)
                clase.return_value.procesar.assert_called_once_with(mensaje(update_id=1))
                self.assertEqual(telegram_bot.leer_offset(ruta_nuevo), 2)
                self.assertEqual(telegram_bot.leer_offset(ruta_viejo), 700)
                self.assertEqual(telegram_bot.leer_offset(ruta), 999)


if __name__ == '__main__':
    unittest.main()
