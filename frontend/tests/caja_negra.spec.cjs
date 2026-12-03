const { test, expect } = require('./fixtures.cjs')
const api = 'http://127.0.0.1:5059'

async function sesion(request, email) {
  const respuesta = await request.post(`${api}/api/auth/login`, { data: { email, password: 'Prueba123!' } })
  expect(respuesta.status()).toBe(200)
  return { Authorization: `Bearer ${(await respuesta.json()).token}` }
}

test('entradas inválidas no crean pedidos ni descuentan stock; nota de 500 caracteres se conserva', async ({ page }, testInfo) => {
  const headers = await sesion(page.request, 'cliente@example.test')
  const catalogo = await (await page.request.get(`${api}/api/productos`)).json()
  const producto = catalogo.data[0]
  const base = { modalidad: 'PARA_LLEVAR', metodo_pago: 'EFECTIVO',
    items: [{ producto_id: producto.id, cantidad: 1 }] }
  const invalidos = [
    ...[0, -1, 1.5, '1'].map((cantidad) => ({ ...base, items: [{ producto_id: producto.id, cantidad }] })),
    { ...base, items: [] }, { ...base, metodo_pago: 'CHEQUE' },
    { ...base, observaciones: 'x'.repeat(501) },
  ]
  const evidencias = []
  for (const [indice, data] of invalidos.entries()) {
    const respuesta = await page.request.post(`${api}/api/pedidos`, { headers, data })
    expect(respuesta.status()).toBe(400)
    evidencias.push({ subcaso: indice + 1, cantidad: data.items[0]?.cantidad,
      items: data.items.length, metodo_pago: data.metodo_pago,
      longitud_observaciones: data.observaciones?.length || 0,
      estado_http: respuesta.status(), respuesta: await respuesta.json() })
  }
  const sinPedidos = await (await page.request.get(`${api}/api/pedidos/mis-pedidos`, { headers })).json()
  expect(sinPedidos.data).toHaveLength(0)
  const despues = await (await page.request.get(`${api}/api/productos`)).json()
  expect(despues.data.find((p) => p.id === producto.id).inventario.stock_actual).toBe(producto.inventario.stock_actual)
  const valido = await page.request.post(`${api}/api/pedidos`, { headers,
    data: { ...base, observaciones: 'x'.repeat(500), total: 0 } })
  expect(valido.status()).toBe(201)
  const resultado = await valido.json()
  expect(resultado.data.pedido.observaciones).toHaveLength(500)
  expect(Number(resultado.data.pedido.total)).toBe(Number(producto.precio))
  await testInfo.attach('Particiones y límites HTTP', { contentType: 'application/json',
    body: Buffer.from(JSON.stringify({ entradas_invalidas: evidencias,
      pedidos_tras_rechazos: sinPedidos.data.length, stock_antes: producto.inventario.stock_actual,
      stock_tras_rechazos: despues.data.find((p) => p.id === producto.id).inventario.stock_actual,
      nota_valida_caracteres: resultado.data.pedido.observaciones.length,
      total_calculado: resultado.data.pedido.total }, null, 2)) })
  await page.goto('/catalogo')
})

test('un cliente no obtiene pedidos ajenos y un vendedor no modifica inventario', async ({ page }) => {
  const cliente = await sesion(page.request, 'cliente@example.test')
  const catalogo = await (await page.request.get(`${api}/api/productos`)).json()
  const producto = catalogo.data[0]
  const creado = await page.request.post(`${api}/api/pedidos`, { headers: cliente,
    data: { modalidad: 'PARA_LLEVAR', items: [{ producto_id: producto.id, cantidad: 1 }] } })
  expect(creado.status()).toBe(201)
  expect((await page.request.post(`${api}/api/auth/registro`, { data: {
    nombre: 'Otro cliente', email: 'otro-caja-negra@example.test', password: 'Prueba123!',
  } })).status()).toBe(202)
  const otro = await sesion(page.request, 'otro-caja-negra@example.test')
  const historial = await (await page.request.get(`${api}/api/pedidos/mis-pedidos`, { headers: otro })).json()
  expect(historial.data).toHaveLength(0)
  expect((await page.request.get(`${api}/api/pedidos`, { headers: otro })).status()).toBe(403)
  const vendedor = await sesion(page.request, 'vendedor@example.test')
  expect((await page.request.put(`${api}/api/inventario/${producto.id}`, { headers: vendedor,
    data: { stock_actual: 999, stock_minimo: 0 } })).status()).toBe(403)
  const despues = await (await page.request.get(`${api}/api/productos`)).json()
  expect(despues.data.find((p) => p.id === producto.id).inventario.stock_actual).toBe(producto.inventario.stock_actual - 1)
  const propio = await (await page.request.get(`${api}/api/pedidos/mis-pedidos`, { headers: cliente })).json()
  expect(propio.data).toHaveLength(1)
  await page.goto('/catalogo')
})
