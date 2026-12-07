"""La clave de servidor nueva no se envía como JWT a la API de datos."""
import os
import unittest
from unittest.mock import patch

from app import get_supabase_client


class SupabaseSecretClientTests(unittest.TestCase):
    def test_clave_nueva_no_se_envia_como_bearer(self):
        with patch.dict(os.environ, {
            'SUPABASE_URL': 'https://example.supabase.co',
            'SUPABASE_KEY': 'sb_secret_ejemplo',
        }):
            client = get_supabase_client()
        headers = client.postgrest.session.headers
        self.assertEqual(headers['apikey'], 'sb_secret_ejemplo')
        self.assertNotIn('Authorization', headers)


if __name__ == '__main__':
    unittest.main()
