import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import app


class EspecialTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.usuario = {'id': 7, 'roles': ['ADMINISTRADOR']}
        self.db = MagicMock()
        self.db.rpc.return_value.execute.return_value = SimpleNamespace(data={'id': 1})
        for p in (patch.object(app, 'identidad_supabase', return_value='uuid'),
                  patch.object(app, 'cargar_usuario', side_effect=lambda _: self.usuario),
                  patch.object(app, 'get_supabase_client', return_value=self.db)):
            p.start(); self.addCleanup(p.stop)
        self.headers = {'Authorization': 'Bearer prueba'}
        self.config = {'cantidades': [2], 'sabores': [2, 3], 'regla_precio': 'FIJO'}

    def test_solo_administrador(self):
        for rol in ('CLIENTE', 'VENDEDOR'):
            self.usuario['roles'] = [rol]
            self.assertEqual(self.client.put('/api/productos/1/especial', json={'especial': self.config}, headers=self.headers).status_code, 403)
        self.db.rpc.assert_not_called()

    def test_configuracion_invalida(self):
        for config in ([], {}, {**self.config, 'sabores': [2, 2]}, {**self.config, 'cantidades': [4]},
                       {**self.config, 'cantidades': [True]}, {**self.config, 'regla_precio': 'GRATIS'},
                       {**self.config, 'sabores': [2, '3']}):
            with self.subTest(config=config):
                self.assertEqual(self.client.put('/api/productos/1/especial', json={'especial': config}, headers=self.headers).status_code, 400)
        self.db.rpc.assert_not_called()

    def test_identidad_servidor_y_desactivacion(self):
        self.assertEqual(self.client.put('/api/productos/1/especial', json={'especial': self.config, 'usuario_id': 99}, headers=self.headers).status_code, 200)
        self.db.rpc.assert_called_with('configurar_pizza_especial', {'p_actor': 7, 'p_producto': 1, 'p_config': self.config})
        self.assertEqual(self.client.put('/api/productos/1/especial', json={'especial': None}, headers=self.headers).status_code, 200)
        self.assertIsNone(self.db.rpc.call_args.args[1]['p_config'])

    def test_items_no_aceptan_precios_ni_recetas_del_cliente(self):
        self.assertEqual(app.items_validados([{'producto_id': 1, 'cantidad': 2, 'sabores': [3, 2],
            'precio': 0, 'receta_especial': []}]), [{'producto_id': 1, 'cantidad': 2, 'sabores': [2, 3]}])
        for sabores in ([], None, '2,3', [2, 2], [2, True], [1, 2, 3], [1, 2147483648]):
            with self.subTest(sabores=sabores), self.assertRaises(ValueError):
                app.items_validados([{'producto_id': 1, 'cantidad': 1, 'sabores': sabores}])

    def test_receta_base_comun(self):
        r = self.client.put('/api/recetas/1', json={'version': 0, 'items': [{'insumo_id': 2, 'cantidad': 1, 'es_base': True}]}, headers=self.headers)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(self.db.rpc.call_args.args[1]['p_items'][0]['es_base'])
        r = self.client.put('/api/recetas/1', json={'version': 0, 'items': [{'insumo_id': 2, 'cantidad': 1, 'es_base': 'true'}]}, headers=self.headers)
        self.assertEqual(r.status_code, 400)
