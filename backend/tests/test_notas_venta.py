import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from postgrest.exceptions import APIError
import app


class NotasVentaTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.usuario = {'id': 7, 'roles': ['VENDEDOR']}
        self.db = MagicMock()
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data={'id': 1, 'numero': 'NV-0000000001'})
        for mock in (patch.object(app, 'identidad_supabase', return_value='uuid'),
                     patch.object(app, 'cargar_usuario', side_effect=lambda _: self.usuario),
                     patch.object(app, 'get_supabase_client', return_value=self.db)):
            mock.start(); self.addCleanup(mock.stop)
        self.headers = {'Authorization': 'Bearer access'}

    def test_emite_con_actor_de_sesion(self):
        r = self.client.post('/api/ventas/3/nota', json={'p_actor': 999, 'total': 0}, headers=self.headers)
        self.assertEqual(r.status_code, 200)
        self.db.rpc.assert_called_once_with('generar_nota_venta', {'p_actor': 7, 'p_venta': 3})
        self.assertEqual(r.json['data']['numero'], 'NV-0000000001')

    def test_cliente_y_sin_sesion_no_pueden_emitir(self):
        self.usuario['roles'] = ['CLIENTE']
        self.assertEqual(self.client.post('/api/ventas/3/nota', headers=self.headers).status_code, 403)
        self.assertEqual(self.client.post('/api/ventas/3/nota').status_code, 401)
        self.db.rpc.assert_not_called()

    def test_errores_sql_y_migracion_faltante(self):
        for codigo, esperado in [('42501', 403), ('P0002', 404), ('PGRST202', 503)]:
            self.db.rpc.return_value.execute.side_effect = APIError({'code': codigo, 'message': 'Error controlado', 'details': None, 'hint': None})
            r = self.client.post('/api/ventas/3/nota', headers=self.headers)
            self.assertEqual(r.status_code, esperado)
            if esperado == 503: self.assertIn('009', r.json['mensaje'])
