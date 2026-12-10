import copy
import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import httpx
from integrations import enviar_telegram, responder_asistente, notificar_insumos, notificar_pedido, telegram_api


def respuesta(datos, status=200):
    return SimpleNamespace(status_code=status, is_error=status >= 400, json=lambda: datos)


def llamada(nombre='consultar_ventas', argumentos='{}', identificador='call_1'):
    return respuesta({'choices': [{'message': {'tool_calls': [
        {'id': identificador, 'type': 'function', 'function': {'name': nombre, 'arguments': argumentos}}]}}]})


def final(texto='Total: 42'):
    return respuesta({'choices': [{'message': {'content': texto}, 'finish_reason': 'stop'}]})


class IntegracionesTests(unittest.TestCase):
    def setUp(self):
        configuracion = patch.dict(os.environ, {'TELEGRAM_ENABLED': '0', 'ASSISTANT_ENABLED': '1',
            'GROQ_API_KEY': 'clave-prueba', 'GROQ_MODEL': 'modelo-prueba'})
        configuracion.start()
        self.addCleanup(configuracion.stop)
        self.herramienta = MagicMock(return_value={'total': 42})
        self.herramientas = {'consultar_ventas': {'descripcion': 'Ventas', 'consultar': self.herramienta}}
        self.mensajes = [{'role': 'user', 'content': 'Ventas'}]

    def test_telegram_desactivado_no_envia(self):
        with patch('integrations.httpx.post') as enviar:
            self.assertFalse(enviar_telegram('Prueba'))
            enviar.assert_not_called()

    def test_telegram_fallido_no_interrumpe_operacion_ni_expone_token(self):
        with patch.dict(os.environ, {'TELEGRAM_ENABLED': '1', 'TELEGRAM_BOT_TOKEN': 'token-privado', 'TELEGRAM_CHAT_ID': '123'}), \
             patch('integrations.httpx.post', side_effect=RuntimeError('https://api.telegram.org/bottoken-privado')):
            with self.assertLogs('integrations', level='WARNING') as mensajes:
                self.assertFalse(enviar_telegram('Prueba'))
            self.assertNotIn('token-privado', str(mensajes.output))

    def test_telegram_identifica_conflicto_sin_exponer_token(self):
        with patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': 'token-privado'}), \
             patch('integrations.httpx.post', return_value=SimpleNamespace(status_code=409)):
            with self.assertRaisesRegex(RuntimeError, 'HTTP 409') as error:
                telegram_api('getUpdates')
            self.assertNotIn('token-privado', str(error.exception))

    def test_telegram_identifica_timeout_sin_exponer_url(self):
        fallo = httpx.ReadTimeout('https://api.telegram.org/bottoken-privado/getUpdates')
        with patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': 'token-privado'}), \
             patch('integrations.httpx.post', side_effect=fallo):
            with self.assertRaisesRegex(RuntimeError, 'ReadTimeout') as error:
                telegram_api('getUpdates')
            self.assertNotIn('token-privado', str(error.exception))

    def test_asistente_sin_configuracion_no_consume_api(self):
        for datos in ({'ASSISTANT_ENABLED': '0'}, {'GROQ_API_KEY': ''}, {'GROQ_MODEL': ''}):
            with patch.dict(os.environ, datos), patch('integrations.httpx.Client') as cliente:
                with self.assertRaises(RuntimeError):
                    responder_asistente(self.mensajes, self.herramientas)
                cliente.assert_not_called()

    def test_function_call_y_datos_reales(self):
        peticiones = []
        def post(url, **kwargs):
            peticiones.append((url, copy.deepcopy(kwargs)))
            return llamada() if len(peticiones) == 1 else final()
        with patch('integrations.httpx.Client') as cliente:
            cliente.return_value.__enter__.return_value.post.side_effect = post
            self.assertEqual(responder_asistente(self.mensajes, self.herramientas), 'Total: 42')
        self.herramienta.assert_called_once_with()
        self.assertEqual(peticiones[0][0], 'https://api.groq.com/openai/v1/chat/completions')
        self.assertEqual(peticiones[0][1]['json']['tool_choice'], 'required')
        contexto = peticiones[1][1]['json']['messages']
        self.assertTrue(any(m.get('role') == 'tool' and m['content'] == '{"total": 42}' for m in contexto))
        self.assertTrue(any(m.get('role') == 'system' and 'America/La_Paz' in m['content'] for m in contexto))
        self.assertFalse(any('Authorization' in m.get('content', '') for m in contexto if isinstance(m.get('content'), str)))

    def test_herramientas_y_argumentos_no_autorizados_no_se_ejecutan(self):
        for nombre, argumentos in [('borrar_usuarios', '{}'), ('consultar_ventas', '{"sql":"DELETE"}'),
                                   ('consultar_ventas', 'mal-json'), ('consultar_ventas', '[]')]:
            with self.subTest(nombre=nombre, argumentos=argumentos), patch('integrations.httpx.Client') as cliente:
                post = cliente.return_value.__enter__.return_value.post
                post.side_effect = [llamada(nombre, argumentos), final('Operación no disponible')]
                responder_asistente(self.mensajes, self.herramientas)
                self.herramienta.assert_not_called()
                self.assertIn('no permitidos', post.call_args.kwargs['json']['messages'][-1]['content'])

    def test_fechas_y_paginacion_se_validan_antes_de_consultar(self):
        self.herramientas['consultar_ventas']['parametros'] = {'type': 'object', 'properties': {
            'desde': {'type': 'string', 'pattern': '[0-9]{4}-[0-9]{2}-[0-9]{2}'},
            'pagina': {'type': 'integer', 'minimum': 1, 'maximum': 5}}, 'required': ['desde']}
        for argumentos in ('{}', '{"desde":"ayer"}', '{"desde":"2026-10-26","pagina":true}',
                           '{"desde":"2026-10-26","pagina":0}', '{"desde":"2026-10-26","pagina":6}'):
            with patch('integrations.httpx.Client') as cliente:
                cliente.return_value.__enter__.return_value.post.side_effect = [llamada(argumentos=argumentos), final('Revisa las fechas')]
                responder_asistente(self.mensajes, self.herramientas)
        self.herramienta.assert_not_called()
        with patch('integrations.httpx.Client') as cliente:
            cliente.return_value.__enter__.return_value.post.side_effect = [llamada(argumentos='{"desde":"2026-10-26","pagina":2}'), final()]
            responder_asistente(self.mensajes, self.herramientas)
        self.herramienta.assert_called_once_with(desde='2026-10-26', pagina=2)

    def test_cuota_agotada_no_reintenta_ni_expone_respuesta_privada(self):
        with patch('integrations.httpx.Client') as cliente:
            post = cliente.return_value.__enter__.return_value.post
            post.return_value = respuesta({'error': 'clave-prueba'}, 429)
            with self.assertRaisesRegex(RuntimeError, 'límite de consultas') as error:
                responder_asistente(self.mensajes, self.herramientas)
            post.assert_called_once()
            self.assertNotIn('clave-prueba', str(error.exception))
        self.herramienta.assert_not_called()

    def test_fallo_de_red_no_expone_cabeceras(self):
        with patch('integrations.httpx.Client') as cliente:
            cliente.return_value.__enter__.return_value.post.side_effect = httpx.ConnectError('Authorization clave-prueba')
            with self.assertRaisesRegex(RuntimeError, 'conectar con GroqCloud') as error:
                responder_asistente(self.mensajes, self.herramientas)
            self.assertNotIn('clave-prueba', str(error.exception))

    def test_datos_no_disponibles_no_rompen_el_bucle_ni_exponen_error(self):
        self.herramienta.side_effect = RuntimeError('secreto-de-db')
        with patch('integrations.httpx.Client') as cliente:
            post = cliente.return_value.__enter__.return_value.post
            post.side_effect = [llamada(), final('No pude consultar los datos')]
            self.assertEqual(responder_asistente(self.mensajes, self.herramientas), 'No pude consultar los datos')
            self.assertNotIn('secreto-de-db', post.call_args.kwargs['json']['messages'][-1]['content'])

    def test_respuesta_sin_herramientas_se_rechaza_y_bucle_es_limitado(self):
        with patch('integrations.httpx.Client') as cliente:
            cliente.return_value.__enter__.return_value.post.return_value = final('Total inventado: 999')
            with self.assertRaisesRegex(RuntimeError, 'respaldada'):
                responder_asistente(self.mensajes, self.herramientas)
        with patch('integrations.httpx.Client') as cliente:
            post = cliente.return_value.__enter__.return_value.post
            post.return_value = llamada()
            with self.assertRaisesRegex(RuntimeError, 'límite de herramientas'):
                responder_asistente(self.mensajes, self.herramientas)
            self.assertEqual(post.call_count, 4)

    def test_alerta_de_insumos_bajos_y_pedido_sin_envios_si_desactivado(self):
        with patch('integrations.enviar_telegram') as enviar:
            notificar_insumos([{'id': 1, 'nombre': 'Harina', 'unidad': 'kg', 'stock_actual': 2, 'stock_minimo': 2, 'activo': True},
                               {'id': 2, 'nombre': 'Queso', 'unidad': 'kg', 'stock_actual': 5, 'stock_minimo': 1, 'activo': True}])
            enviar.assert_called_once()
            self.assertIn('Harina', enviar.call_args.args[0])
        fabrica = MagicMock()
        notificar_pedido({'id': 1, 'total': 20, 'estado': 'PENDIENTE'}, fabrica)
        fabrica.assert_not_called()

    def test_pedido_notifica_tambien_insumos_reservados_bajos(self):
        def consulta(datos):
            q = MagicMock()
            for metodo in ('select', 'eq', 'in_'):
                getattr(q, metodo).return_value = q
            q.execute.return_value = SimpleNamespace(data=datos)
            return q
        db = MagicMock()
        db.table.side_effect = [consulta([{'producto_id': 1}]), consulta([]), consulta([{'insumo_id': 2}]),
                               consulta([{'id': 2, 'nombre': 'Harina', 'unidad': 'kg', 'stock_actual': 1, 'stock_minimo': 2, 'activo': True}])]
        with patch.dict(os.environ, {'TELEGRAM_ENABLED': '1', 'TELEGRAM_BOT_TOKEN': 'falso', 'TELEGRAM_CHAT_ID': '123'}), \
             patch('integrations.enviar_telegram', return_value=True) as enviar:
            notificar_pedido({'id': 1, 'total': 20, 'estado': 'PENDIENTE'}, lambda: db)
            self.assertEqual(enviar.call_count, 2)
            self.assertIn('Nuevo pedido #1', enviar.call_args_list[0].args[0])
            self.assertIn('Harina', enviar.call_args_list[1].args[0])


if __name__ == '__main__':
    unittest.main()
