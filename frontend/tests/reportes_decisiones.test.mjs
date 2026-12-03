import assert from 'node:assert/strict'
import test from 'node:test'
import { diasInclusivos, fechasValidas, productosMenosVendidos, ventasPorMes,
  ventasPorSemana, variacionPorcentual } from '../src/utils/reportes.js'

test('los dos períodos admiten un día y un año bisiesto completo', () => {
  assert.equal(diasInclusivos('2026-12-01', '2026-12-01'), 1)
  assert.equal(fechasValidas('2024-01-01', '2024-12-31'), true)
  assert.equal(fechasValidas('2023-01-01', '2024-12-31'), false)
  assert.equal(variacionPorcentual(15, 10), 50)
  assert.equal(variacionPorcentual(15, 0), null)
})

test('el ranking conserva productos con cero ventas y el calendario conserva meses vacíos', () => {
  const ranking = productosMenosVendidos({ ranking_productos: [
    { id: 1, nombre: 'Margarita', cantidad: 4 },
    { id: 2, nombre: 'Especial', cantidad: 0 },
  ] })
  assert.deepEqual(ranking.map((fila) => fila.id), [2, 1])
  const meses = ventasPorMes({ por_dia: [{ fecha: '2026-02-05', total: '20' }] }, 2026)
  assert.equal(meses.length, 12)
  assert.deepEqual(meses.slice(0, 3).map((fila) => fila.valor), [0, 20, 0])
})

test('el promedio semanal incluye días sin venta en un intervalo parcial', () => {
  const dias = ventasPorSemana({ por_dia: [{ fecha: '2026-12-01', total: '60' }] },
    '2026-12-01', '2026-12-15')
  assert.equal(dias.find((fila) => fila.etiqueta === 'Martes').valor, 20)
  assert.equal(dias.find((fila) => fila.etiqueta === 'Lunes').valor, 0)
})
