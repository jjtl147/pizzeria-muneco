"""Caminos y límites seleccionados a partir de la primera medición de cobertura."""
import unittest

import app


class CajaBlancaTests(unittest.TestCase):
    def test_metodo_pago_normaliza_los_dos_valores_permitidos(self):
        for entrada, esperado in [(' efectivo ', 'EFECTIVO'), ('qr', 'QR')]:
            with self.subTest(entrada=entrada):
                self.assertEqual(app.metodo_validado({'metodo_pago': entrada}), esperado)

    def test_metodo_pago_rechaza_fuera_del_conjunto_y_tipo_invalido(self):
        for valor in ['TARJETA', 'tarjeta', 'CHEQUE', '', 'TRANSFERENCIA', None, 1, True]:
            with self.subTest(valor=valor), self.assertRaises(ValueError):
                app.metodo_validado({'metodo_pago': valor})

    def test_limite_de_cien_items_acepta_cien_y_rechaza_ciento_uno(self):
        linea = {'producto_id': 1, 'cantidad': 1}
        self.assertEqual(len(app.items_validados([linea.copy() for _ in range(100)])), 100)
        with self.assertRaises(ValueError):
            app.items_validados([linea.copy() for _ in range(101)])
