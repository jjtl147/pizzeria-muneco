import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from postgrest.exceptions import APIError
import app


class InsumosTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.usuario = {'id': 7, 'nombre': 'Prueba', 'roles': ['ADMINISTRADOR']}
        self.db = MagicMock()
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data={'id': 1})
        for item in (patch.object(app, 'identidad_supabase', return_value='uuid'),
                     patch.object(app, 'cargar_usuario', side_effect=lambda _: self.usuario),
                     patch.object(app, 'get_supabase_client', return_value=self.db)):
            item.start()
            self.addCleanup(item.stop)
        self.headers = {'Authorization': 'Bearer access'}
        self.insumo = {'nombre': ' Harina ', 'unidad': 'kg', 'stock_actual': '10.250', 'stock_minimo': 2}

    def test_cantidad_decimal_e_identidad_del_servidor(self):
        r = self.client.post('/api/insumos', json={**self.insumo, 'usuario_id': 999}, headers=self.headers)
        self.assertEqual(r.status_code, 201)
        nombre, datos = self.db.rpc.call_args.args
        self.assertEqual(nombre, 'guardar_insumo')
        self.assertEqual(datos, {'p_actor': 7, 'p_insumo': None, 'p_version': None, 'p_datos': {
            'nombre': 'Harina', 'unidad': 'kg', 'stock_actual': '10.250', 'stock_minimo': '2.000', 'activo': True}})

    def test_cantidades_invalidas_no_llegan_a_la_base(self):
        for campo in ('stock_actual', 'stock_minimo'):
            for valor in (None, True, {}, [], -1, 'NaN', 'Infinity', '1.0001', '1000000000', ''):
                with self.subTest(campo=campo, valor=valor):
                    r = self.client.post('/api/insumos', json={**self.insumo, campo: valor}, headers=self.headers)
                    self.assertEqual(r.status_code, 400)
        for datos in ({'unidad': 'sacos'}, {'nombre': ' '}, {'activo': 'false'}, {'nombre': 'a' * 101}):
            self.assertEqual(self.client.post('/api/insumos', json={**self.insumo, **datos}, headers=self.headers).status_code, 400)
        self.db.rpc.assert_not_called()

    def test_edicion_requiere_version_y_conflicto_no_se_oculta(self):
        r = self.client.put('/api/insumos/1', json=self.insumo, headers=self.headers)
        self.assertEqual(r.status_code, 400)
        self.db.rpc.return_value.execute.side_effect = APIError({
            'code': '40001', 'message': 'El insumo cambió. Recargue.', 'details': None, 'hint': None})
        r = self.client.put('/api/insumos/1', json={**self.insumo, 'version': 1}, headers=self.headers)
        self.assertEqual(r.status_code, 409)
        self.assertIn('Recargue', r.json['mensaje'])

    def test_receta_valida_duplicados_y_cantidades(self):
        for items in ({}, [None], [{'insumo_id': 1, 'cantidad': 0}], [{'insumo_id': True, 'cantidad': 1}],
                      [{'insumo_id': 1, 'cantidad': 1}, {'insumo_id': 1, 'cantidad': 2}],
                      [{'insumo_id': 1, 'cantidad': '0.0001'}], [{}] * 101):
            with self.subTest(items=items):
                r = self.client.put('/api/recetas/2', json={'version': 0, 'items': items}, headers=self.headers)
                self.assertEqual(r.status_code, 400)
        self.db.rpc.assert_not_called()
        r = self.client.put('/api/recetas/2', json={'version': 0, 'items': [
            {'insumo_id': 1, 'cantidad': '0.250'}]}, headers=self.headers)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.db.rpc.call_args.args, ('guardar_receta', {
            'p_actor': 7, 'p_producto': 2, 'p_version': 0, 'p_items': [{'insumo_id': 1, 'cantidad': '0.250'}]}))

    def test_receta_vacia_permite_productos_sin_elaboracion(self):
        r = self.client.put('/api/recetas/2', json={'version': 0, 'items': []}, headers=self.headers)
        self.assertEqual(r.status_code, 200)

    def test_consumo_semana_completa_en_bolivia(self):
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data=[])
        r = self.client.get('/api/reportes/consumo-insumos?semana=2026-10-22', headers=self.headers)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json['desde'], '2026-10-19')
        self.assertEqual(r.json['hasta'], '2026-10-25')
        self.db.rpc.assert_called_once_with('reporte_consumo_insumos', {
            'p_desde': '2026-10-19T00:00:00-04:00', 'p_hasta': '2026-10-26T00:00:00-04:00'})

    def test_semana_requerida_y_valida_antes_de_consultar(self):
        for valor in ('', 'invalida', '2026-02-30', '9999-12-31'):
            r = self.client.get('/api/reportes/consumo-insumos', query_string={'semana': valor}, headers=self.headers)
            self.assertEqual(r.status_code, 400)
        self.db.rpc.assert_not_called()

    def test_permisos_en_todos_los_endpoints(self):
        for rol in ('CLIENTE', 'VENDEDOR'):
            self.usuario['roles'] = [rol]
            for metodo, ruta in [('GET', '/api/insumos'), ('POST', '/api/insumos'), ('PUT', '/api/insumos/1'),
                                 ('GET', '/api/recetas/1'), ('PUT', '/api/recetas/1'),
                                 ('GET', '/api/reportes/consumo-insumos?semana=2026-10-22')]:
                self.assertEqual(self.client.open(ruta, method=metodo, json={}, headers=self.headers).status_code, 403)
                self.assertEqual(self.client.open(ruta, method=metodo, json={}).status_code, 401)
        self.db.rpc.assert_not_called()
        self.db.table.assert_not_called()

    def test_migracion_faltante_devuelve_mensaje_util(self):
        self.db.rpc.return_value.execute.side_effect = APIError({
            'code': 'PGRST202', 'message': 'interno', 'details': None, 'hint': None})
        r = self.client.post('/api/insumos', json=self.insumo, headers=self.headers)
        self.assertEqual(r.status_code, 503)
        self.assertIn('migración 006', r.json['mensaje'])
        self.assertNotIn('interno', r.json['mensaje'])


if __name__ == '__main__':
    unittest.main()
