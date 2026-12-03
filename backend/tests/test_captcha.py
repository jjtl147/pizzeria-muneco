import os
import unittest
from unittest.mock import patch

import httpx

import app
import captcha


class CaptchaTests(unittest.TestCase):
    def setUp(self):
        config = patch.dict(os.environ, {'CAPTCHA_PROVIDER': 'turnstile',
                                        'CAPTCHA_SITE_KEY': 'publica', 'CAPTCHA_SECRET_KEY': 'privada'})
        config.start(); self.addCleanup(config.stop)
        self.client = app.app.test_client()

    def test_config_solo_expone_clave_publica(self):
        r = self.client.get('/api/auth/config')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json['captcha']['site_key'], 'publica')
        self.assertNotIn('privada', r.get_data(as_text=True))
        self.assertEqual(r.headers['Cache-Control'], 'no-store')

    def test_config_parcial_bloquea_auth(self):
        with patch.dict(os.environ, {'CAPTCHA_SECRET_KEY': ''}):
            r = self.client.get('/api/auth/config')
            self.assertEqual(r.status_code, 503)
            with self.assertRaises(captcha.CaptchaError): captcha.verificar({'captcha_token': 'x'})

    def test_sin_claves_no_consulta_servicios(self):
        with patch.dict(os.environ, {'CAPTCHA_SITE_KEY': '', 'CAPTCHA_SECRET_KEY': ''}), patch.object(captcha.httpx, 'post') as remoto:
            captcha.verificar({})
            remoto.assert_not_called()

    def test_no_se_puede_eludir_captcha_desde_api(self):
        for ruta, datos in [('/api/auth/login', {'email': 'a@example.test', 'password': 'Prueba123!'}),
                            ('/api/auth/registro', {'nombre': 'Prueba', 'email': 'a@example.test', 'password': 'Prueba123!'}),
                            ('/api/auth/recuperar', {'email': 'a@example.test'})]:
            with self.subTest(ruta=ruta), patch.object(app, 'solicitar') as remoto, patch.object(app, 'get_supabase_client') as db:
                r = self.client.post(ruta, json=datos)
                self.assertEqual(r.status_code, 400)
                remoto.assert_not_called(); db.assert_not_called()

    def test_token_validado_por_proveedor_rechazos_y_timeout(self):
        with patch.object(captcha.httpx, 'post', return_value=httpx.Response(200, json={'success': True}, request=httpx.Request('POST', 'https://test.invalid'))) as remoto:
            captcha.verificar({'captcha_token': 'respuesta'})
            self.assertEqual(remoto.call_args.kwargs['data'], {'secret': 'privada', 'response': 'respuesta'})
            self.assertIn('cloudflare.com', remoto.call_args.args[0])
        for respuesta in [httpx.Response(200, json={'success': False}, request=httpx.Request('POST', 'https://test.invalid')),
                          httpx.Response(200, json={'success': 'true'}, request=httpx.Request('POST', 'https://test.invalid'))]:
            with patch.object(captcha.httpx, 'post', return_value=respuesta):
                with self.assertRaises(captcha.CaptchaError) as ctx: captcha.verificar({'captcha_token': 'reutilizado'})
                self.assertEqual(ctx.exception.status, 400)
        with patch.object(captcha.httpx, 'post', side_effect=httpx.ConnectTimeout('privado')):
            with self.assertRaises(captcha.CaptchaError) as ctx: captcha.verificar({'captcha_token': 'respuesta'})
            self.assertEqual(ctx.exception.status, 503)
            self.assertNotIn('privado', str(ctx.exception))


if __name__ == '__main__':
    unittest.main()
