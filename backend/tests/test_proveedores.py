import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from postgrest.exceptions import APIError
import app


class ProveedoresTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.usuario = {'id': 7, 'roles': ['ADMINISTRADOR']}
        self.db = MagicMock()
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data={'id': 1})
        for mock in (patch.object(app, 'identidad_supabase', return_value='uuid'),
                     patch.object(app, 'cargar_usuario', side_effect=lambda _: self.usuario),
                     patch.object(app, 'get_supabase_client', return_value=self.db)):
            mock.start(); self.addCleanup(mock.stop)
        self.headers = {'Authorization': 'Bearer access'}

    def test_actor_procede_de_sesion_y_no_del_cliente(self):
        r = self.client.post('/api/proveedores', json={'nombre': ' Harinas ', 'usuario_id': 999}, headers=self.headers)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.db.rpc.call_args.args, ('guardar_proveedor', {
            'p_actor': 7, 'p_proveedor': None, 'p_version': None,
            'p_datos': {'nombre': 'Harinas', 'telefono': '', 'email': '', 'direccion': '', 'activo': True}}))

    def test_datos_invalidos_no_llegan_a_db(self):
        for datos in ({}, {'nombre': ' '}, {'nombre': 'a'*101}, {'nombre': 'A', 'activo': 'false'},
                      {'nombre': 'A', 'email': 'correo'}, {'nombre': 'A', 'telefono': 123}):
            with self.subTest(datos=datos):
                self.assertEqual(self.client.post('/api/proveedores', json=datos, headers=self.headers).status_code, 400)
        self.assertEqual(self.client.put('/api/proveedores/1', json={'nombre': 'A'}, headers=self.headers).status_code, 400)
        self.db.rpc.assert_not_called()

    def test_conflicto_y_migracion_faltante(self):
        for code, status, mensaje in [('40001', 409, 'Recargue'), ('23505', 409, 'existe'), ('PGRST202', 503, '008')]:
            self.db.rpc.return_value.execute.side_effect = APIError({'code': code, 'message': 'Recargue', 'details': None, 'hint': None})
            r = self.client.put('/api/proveedores/1', json={'nombre': 'A', 'version': 1}, headers=self.headers)
            self.assertEqual(r.status_code, status)
            self.assertIn(mensaje, r.json['mensaje'])

    def test_relacion_faltante_en_postgrest_indica_migracion(self):
        self.db.table.return_value.select.return_value.order.return_value.range.return_value.execute.side_effect = APIError({
            'code': 'PGRST200', 'message': 'No relationship between insumos and proveedores', 'details': None, 'hint': None})
        r = self.client.get('/api/insumos', headers=self.headers)
        self.assertEqual(r.status_code, 503)
        self.assertIn('008', r.json['mensaje'])

    def test_permisos(self):
        for rol in ['CLIENTE', 'VENDEDOR']:
            self.usuario['roles'] = [rol]
            for metodo, ruta in [('GET', '/api/proveedores'), ('POST', '/api/proveedores'), ('PUT', '/api/proveedores/1')]:
                self.assertEqual(self.client.open(ruta, method=metodo, json={}, headers=self.headers).status_code, 403)
                self.assertEqual(self.client.open(ruta, method=metodo, json={}).status_code, 401)
        self.db.table.assert_not_called(); self.db.rpc.assert_not_called()

    def test_proveedor_insumo_nullable_o_entero(self):
        base = {'nombre': 'Harina', 'unidad': 'kg', 'stock_actual': 2, 'stock_minimo': 1}
        for valor in [True, 0, -1, '1', {}]:
            self.assertEqual(self.client.post('/api/insumos', json={**base, 'proveedor_id': valor}, headers=self.headers).status_code, 400)
        for valor in [None, 3]:
            r = self.client.post('/api/insumos', json={**base, 'proveedor_id': valor}, headers=self.headers)
            self.assertEqual(r.status_code, 201)
            self.assertEqual(self.db.rpc.call_args.args[1]['p_datos']['proveedor_id'], valor)
