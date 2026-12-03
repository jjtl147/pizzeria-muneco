import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from postgrest.exceptions import APIError
import app


class CuponesTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.usuario = {'id': 7, 'roles': ['ADMINISTRADOR']}
        self.db = MagicMock()
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data={'pedido': {'id': 1, 'total': 90}})
        for mock in (patch.object(app, 'identidad_supabase', return_value='uuid'),
                     patch.object(app, 'cargar_usuario', side_effect=lambda _: self.usuario),
                     patch.object(app, 'get_supabase_client', return_value=self.db),
                     patch.object(app, 'notificar_pedido')):
            mock.start(); self.addCleanup(mock.stop)
        self.headers = {'Authorization': 'Bearer access'}

    def test_admin_guarda_con_identidad_real(self):
        r = self.client.post('/api/cupones', json={'codigo_cupon': ' promo-10 ', 'porcentaje': 10, 'p_actor': 99}, headers=self.headers)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.db.rpc.call_args.args, ('guardar_cupon', {
            'p_actor': 7, 'p_cupon': None, 'p_codigo': 'PROMO-10', 'p_porcentaje': 10, 'p_activo': True, 'p_version': None}))

    def test_validacion(self):
        for cambio in [{'porcentaje': p} for p in [0, 100, -1, True, '10', 2.5, None]] + [
                {'codigo_cupon': 'a'}, {'codigo_cupon': 'UN CODIGO'}, {'codigo_cupon': None},
                {'codigo_cupon': 'X'*25}, {'activo': 'false'}]:
            datos = {'codigo_cupon': 'PROMO', 'porcentaje': 10, **cambio}
            self.assertEqual(self.client.post('/api/cupones', json=datos, headers=self.headers).status_code, 400)
        self.assertEqual(self.client.put('/api/cupones/1', json={'codigo_cupon': 'PROMO', 'porcentaje': 10}, headers=self.headers).status_code, 400)
        self.db.rpc.assert_not_called()

    def test_permisos(self):
        for rol in ['CLIENTE', 'VENDEDOR']:
            self.usuario['roles'] = [rol]
            for metodo, ruta in [('GET', '/api/cupones'), ('POST', '/api/cupones'), ('PUT', '/api/cupones/1')]:
                self.assertEqual(self.client.open(ruta, method=metodo, json={}, headers=self.headers).status_code, 403)
                self.assertEqual(self.client.open(ruta, method=metodo, json={}).status_code, 401)
        self.db.rpc.assert_not_called()
        self.db.table.assert_not_called()

    def test_pedido_ignora_descuento_total_y_porcentaje_del_navegador(self):
        self.usuario['roles'] = ['CLIENTE']
        r = self.client.post('/api/pedidos', headers=self.headers, json={
            'modalidad': 'PARA_LLEVAR', 'items': [{'producto_id': 2, 'cantidad': 1}],
            'codigo_cupon': ' promo ', 'descuento': 999, 'porcentaje': 100, 'total': 0, 'usuario_id': 99})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.db.rpc.call_args.args, ('crear_pedido_con_cupon', {
            'p_usuario_id': 7, 'p_direccion_entrega': 'Para llevar', 'p_telefono_contacto': None,
            'p_metodo_pago': 'EFECTIVO', 'p_items': [{'producto_id': 2, 'cantidad': 1}],
            'p_observaciones': '', 'p_codigo': 'PROMO'}))

    def test_validar_no_escribe_y_rechaza_inactivo(self):
        self.usuario['roles'] = ['CLIENTE']
        consulta = self.db.table.return_value.select.return_value.eq.return_value.eq.return_value
        consulta.execute.return_value = SimpleNamespace(data=[])
        self.assertEqual(self.client.post('/api/cupones/validar', json={'codigo_cupon': 'PROMO'}, headers=self.headers).status_code, 400)
        consulta.execute.return_value = SimpleNamespace(data=[{'codigo': 'PROMO', 'porcentaje': 10}])
        r = self.client.post('/api/cupones/validar', json={'codigo_cupon': 'promo'}, headers=self.headers)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json['data']['porcentaje'], 10)
        self.db.rpc.assert_not_called()

    def test_error_migracion_y_conflicto(self):
        for code, status in [('PGRST202', 503), ('23505', 409), ('40001', 409)]:
            self.db.rpc.return_value.execute.side_effect = APIError({'code': code, 'message': 'guardar_cupon', 'details': None, 'hint': None})
            r = self.client.post('/api/cupones', json={'codigo_cupon': 'PROMO', 'porcentaje': 10}, headers=self.headers)
            self.assertEqual(r.status_code, status)
            if status == 503: self.assertIn('012', r.json['mensaje'])
