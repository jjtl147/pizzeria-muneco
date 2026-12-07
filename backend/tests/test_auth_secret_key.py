"""Compatibilidad de Auth Admin con las claves nuevas de Supabase."""
import os
import unittest
from unittest.mock import patch

import httpx

from auth_supabase import solicitar


class AuthSecretKeyTests(unittest.TestCase):
    def test_clave_nueva_solo_en_apikey_y_heredada_como_bearer(self):
        for clave, esperado in (
            ('sb_secret_ejemplo', {'apikey': 'sb_secret_ejemplo'}),
            ('jwt-heredado', {'apikey': 'jwt-heredado', 'Authorization': 'Bearer jwt-heredado'}),
        ):
            with self.subTest(clave=clave.split('_')[0]), patch.dict(os.environ, {
                'SUPABASE_URL': 'https://example.test', 'SUPABASE_KEY': clave,
            }), patch('auth_supabase.httpx.request', return_value=httpx.Response(200, json={'id': 'uuid'})) as remoto:
                solicitar('POST', '/admin/users', {'email': 'persona@example.test'})
                self.assertEqual(remoto.call_args.kwargs['headers'], esperado)


if __name__ == '__main__':
    unittest.main()
