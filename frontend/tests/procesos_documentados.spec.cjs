const { test, expect } = require('./fixtures.cjs')
const api = 'http://127.0.0.1:5059'
const pg = 'http://127.0.0.1:54329/sql'
async function loginApi(request, email) {
  const r = await request.post(`${api}/api/auth/login`, { data: { email, password: 'Prueba123!' } })
  expect(r.status()).toBe(200)
  return { Authorization: `Bearer ${(await r.json()).token}` }
}
async function query(request, sql, params = [], expected = 200) {
  const r = await request.post(pg, { data: { sql, params } })
  expect(r.status()).toBe(expected)
  return r.json()
}
async function loginUi(page, email) {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill('Prueba123!')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible()
}
async function base(request) {
  const cliente = await loginApi(request, 'cliente@example.test')
  const vendedor = await loginApi(request, 'vendedor@example.test')
  const producto = (await (await request.get(`${api}/api/productos`)).json()).data[0]
  const users = (await query(request, 'SELECT id,email FROM usuarios')).rows
  return { cliente, vendedor, producto,
    cid: users.find(u => u.email === 'cliente@example.test').id,
    vid: users.find(u => u.email === 'vendedor@example.test').id,
    data: { modalidad: 'PARA_LLEVAR', metodo_pago: 'EFECTIVO',
      items: [{ producto_id: producto.id, cantidad: 1 }], observaciones: 'Llamar al llegar' } }
}
async function attach(info, proceso, casos) {
  await info.attach('Casos documentados', { contentType: 'application/json', body: Buffer.from(JSON.stringify({ proceso, casos }, null, 2)) })
}

test('proceso documentado 1: iniciar sesión', async ({ page }, info) => {
  const casos = []
  for (const [id, entrada, data, status] of [
    ['IS-01', 'Correo vacío', { email: '', password: 'Prueba123!' }, 400],
    ['IS-02', 'Contraseña incorrecta', { email: 'cliente@example.test', password: 'Incorrecta123!' }, 401],
    ['IS-03', 'Cuenta inexistente', { email: 'inexistente@example.test', password: 'Prueba123!' }, 401],
  ]) {
    const r = await page.request.post(`${api}/api/auth/login`, { data })
    expect(r.status()).toBe(status)
    const body = await r.json()
    expect(body.status).toBe('error'); expect(body.token).toBeUndefined()
    casos.push({ id, entrada, esperado: 'Rechazo sin sesión', obtenido: `HTTP ${status}; sin token`, estado: 'Aprobado' })
  }
  await loginUi(page, 'cliente@example.test')
  expect(await page.evaluate(() => Object.values(sessionStorage).join(' ').length)).toBeGreaterThan(0)
  casos.push({ id: 'IS-04', entrada: 'Credenciales válidas de cliente', esperado: 'Acceso y sesión disponible', obtenido: 'Interfaz autenticada; opción Cerrar sesión visible', estado: 'Aprobado' })
  await attach(info, 'Iniciar sesión', casos)
})

test('proceso documentado 2: gestionar pedidos', async ({ page }, info) => {
  const registro = await realizarPedido(page)
  // Cada operación comienza con sus propios datos; ambas forman un proceso documental.
  await page.evaluate(() => sessionStorage.clear())
  const reset = await page.request.post(`${api}/__test/reiniciar`)
  expect(reset.status()).toBe(200)
  const cancelacion = await cancelarPedido(page)
  await attach(info, 'Gestionar pedidos', [...registro, ...cancelacion])
})

async function realizarPedido(page) {
  await page.route('https://placehold.co/**', r => r.abort())
  const b = await base(page.request); const casos = []
  for (const [id, entrada, data] of [
    ['PE-01', 'Modalidad vacía', { ...b.data, modalidad: '' }],
    ['PE-02', 'Cantidad cero', { ...b.data, items: [{ producto_id: b.producto.id, cantidad: 0 }] }],
    ['PE-03', 'Cantidad superior a stock', { ...b.data, items: [{ producto_id: b.producto.id, cantidad: b.producto.inventario.stock_actual + 1 }] }],
    ['PE-04', 'Observaciones de 501 caracteres', { ...b.data, observaciones: 'x'.repeat(501) }],
  ]) {
    const r = await page.request.post(`${api}/api/pedidos`, { headers: b.cliente, data })
    expect(r.status()).toBe(400)
    const state = (await query(page.request, 'SELECT stock_actual,(SELECT count(*)::int FROM pedidos) pedidos FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0]
    expect(state.stock_actual).toBe(b.producto.inventario.stock_actual); expect(state.pedidos).toBe(0)
    casos.push({ id, entrada, esperado: 'Rechazo sin pedido ni descuento', obtenido: `HTTP ${r.status()}; pedidos ${state.pedidos}; stock ${state.stock_actual}`, estado: 'Aprobado' })
  }
  const sql = 'SELECT crear_pedido_con_observaciones($1,$2,NULL,$3,$4::jsonb,$5) AS resultado'
  for (const obs of [null, 'x'.repeat(501)]) {
    const r = await query(page.request, sql, [b.cid, 'Calle', 'EFECTIVO', JSON.stringify(b.data.items), obs], 400)
    expect(r.code).toBe('P0001')
    casos.push({ id: obs === null ? 'PB-PE-01' : 'PB-PE-02', entrada: obs === null ? 'Observaciones SQL NULL' : 'Observaciones SQL de 501 caracteres', esperado: 'Rechazo en IF de observaciones', obtenido: r.message, estado: 'Aprobado' })
  }
  const lim = await page.request.post(`${api}/api/pedidos`, { headers: b.cliente, data: { ...b.data, observaciones: 'x'.repeat(500) } })
  expect(lim.status()).toBe(201)
  const pedido = (await lim.json()).data.pedido
  expect(pedido.observaciones).toHaveLength(500)
  const after = (await query(page.request, 'SELECT stock_actual FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0].stock_actual
  expect(after).toBe(b.producto.inventario.stock_actual - 1)
  casos.push({ id: 'PE-05', entrada: 'Un producto y observaciones de 500 caracteres', esperado: 'Crear pedido y descontar una unidad', obtenido: `HTTP 201; observaciones ${pedido.observaciones.length}; stock ${after}`, estado: 'Aprobado' })
  await query(page.request, 'UPDATE pedidos SET observaciones=$1 WHERE id=$2', ['Llamar al llegar', pedido.id])
  await loginUi(page, 'cliente@example.test'); await page.goto('/mis-pedidos')
  await expect(page.getByText('Llamar al llegar')).toBeVisible()
  return casos
}

async function cancelarPedido(page) {
  const b = await base(page.request); const casos = []
  const r = await page.request.post(`${api}/api/pedidos`, { headers: b.cliente, data: { ...b.data, items: [{ producto_id: b.producto.id, cantidad: 2 }] } })
  expect(r.status()).toBe(201); const id = (await r.json()).data.pedido.id
  for (const [codigo, entrada, headers, estado, status] of [
    ['CA-01', 'Cancelación solicitada por cliente', b.cliente, 'CANCELADO', 403],
    ['CA-02', 'Estado no reconocido', b.vendedor, 'DESCONOCIDO', 400],
    ['CA-03', 'Salto de pendiente a entregado', b.vendedor, 'ENTREGADO', 400],
  ]) {
    const x = await page.request.put(`${api}/api/pedidos/${id}/estado`, { headers, data: { estado } })
    expect(x.status()).toBe(status)
    const dato = (await query(page.request, 'SELECT estado FROM pedidos WHERE id=$1', [id])).rows[0]
    expect(dato.estado).toBe('PENDIENTE')
    casos.push({ id: codigo, entrada, esperado: 'Rechazo y pedido pendiente', obtenido: `HTTP ${status}; ${dato.estado}`, estado: 'Aprobado' })
  }
  await loginUi(page, 'vendedor@example.test'); await page.goto('/operacion')
  page.once('dialog', d => d.accept()); await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByText('CANCELADO', { exact: true })).toBeVisible()
  const stock = (await query(page.request, 'SELECT stock_actual FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0].stock_actual
  expect(stock).toBe(b.producto.inventario.stock_actual)
  casos.push({ id: 'CA-04', entrada: 'Vendedor cancela pedido pendiente', esperado: 'Cancelar y devolver dos unidades', obtenido: `CANCELADO; stock ${stock}`, estado: 'Aprobado' })
  const again = await page.request.put(`${api}/api/pedidos/${id}/estado`, { headers: b.vendedor, data: { estado: 'CANCELADO' } })
  expect(again.status()).toBe(200)
  const stock2 = (await query(page.request, 'SELECT stock_actual FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0].stock_actual
  expect(stock2).toBe(stock)
  casos.push({ id: 'CA-05', entrada: 'Repetir la cancelación', esperado: 'Sin segunda devolución', obtenido: `HTTP 200; stock ${stock2}`, estado: 'Aprobado' })
  return casos
}

test('proceso documentado 3: registrar cobro', async ({ page }, info) => {
  const b = await base(page.request); const casos = []
  const r = await page.request.post(`${api}/api/pedidos`, { headers: b.cliente, data: b.data })
  expect(r.status()).toBe(201); const id = (await r.json()).data.pedido.id
  for (const [codigo, entrada, actor, metodo, mensaje] of [
    ['CO-01', 'Actor con rol cliente', b.cid, 'EFECTIVO', 'permisos'],
    ['CO-02', 'Método TRANSFERENCIA', b.vid, 'TRANSFERENCIA', 'Método'],
    ['CO-03', 'Pedido pendiente', b.vid, 'EFECTIVO', 'entregado'],
  ]) {
    const x = await query(page.request, 'SELECT registrar_venta($1,$2,$3)', [actor, id, metodo], 400)
    expect(x.message.toLowerCase()).toContain(mensaje.toLowerCase())
    const n = (await query(page.request, 'SELECT count(*)::int n FROM ventas')).rows[0].n; expect(n).toBe(0)
    casos.push({ id: codigo, entrada, esperado: 'Rechazo sin venta', obtenido: `${x.message}; ventas ${n}`, estado: 'Aprobado' })
  }
  const missing = await query(page.request, 'SELECT registrar_venta($1,$2,$3)', [b.vid, 999999, 'QR'], 400)
  expect(missing.message).toContain('entregado')
  casos.push({ id: 'CO-04', entrada: 'Pedido inexistente', esperado: 'Rechazo sin venta', obtenido: missing.message, estado: 'Aprobado' })
  for (const estado of ['EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO']) {
    const x = await page.request.put(`${api}/api/pedidos/${id}/estado`, { headers: b.vendedor, data: { estado } }); expect(x.status()).toBe(200)
  }
  await loginUi(page, 'vendedor@example.test'); await page.goto('/operacion')
  await expect(page.getByLabel(`Pago del pedido ${id}`).locator('option')).toHaveText(['EFECTIVO', 'QR'])
  await page.getByLabel(`Pago del pedido ${id}`).selectOption('QR')
  await page.getByRole('button', { name: 'Registrar cobro', exact: true }).click()
  await expect(page.getByText('Venta registrada', { exact: true })).toBeVisible()
  const rows = (await query(page.request, 'SELECT metodo_pago,total FROM ventas WHERE pedido_id=$1', [id])).rows
  expect(rows).toHaveLength(1); expect(rows[0].metodo_pago).toBe('QR')
  casos.push({ id: 'CO-05', entrada: 'Pedido entregado, vendedor y QR', esperado: 'Crear una venta con total del pedido', obtenido: `Una venta; QR; total ${rows[0].total}`, estado: 'Aprobado' })
  const dup = await query(page.request, 'SELECT registrar_venta($1,$2,$3)', [b.vid, id, 'QR'], 400)
  expect(dup.message).toContain('ya fue registrada')
  expect((await query(page.request, 'SELECT count(*)::int n FROM ventas WHERE pedido_id=$1', [id])).rows[0].n).toBe(1)
  casos.push({ id: 'CO-06', entrada: 'Repetir el cobro', esperado: 'Rechazo y una sola venta', obtenido: dup.message, estado: 'Aprobado' })
  await attach(info, 'Registrar cobro', casos)
})

test('proceso documentado 4: ajustar inventario', async ({ page }, info) => {
  const b = await base(page.request); const casos = []; const stock = b.producto.inventario.stock_actual
  for (const [id, entrada, cantidad, esperado] of [
    ['IN-01', 'Stock negativo', -1, stock], ['IN-02', 'Stock esperado obsoleto', 15, stock + 1],
  ]) {
    const x = await query(page.request, 'SELECT ajustar_inventario($1,$2,$3,$4)', [b.producto.id, cantidad, 5, esperado], 400)
    expect((await query(page.request, 'SELECT stock_actual FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0].stock_actual).toBe(stock)
    casos.push({ id, entrada, esperado: 'Rechazo sin modificar stock', obtenido: x.message, estado: 'Aprobado' })
  }
  const nuevo = (await query(page.request, "INSERT INTO productos(nombre,precio,tamano) VALUES('Producto sin inventario',1,'Único') RETURNING id")).rows[0].id
  const bad = await query(page.request, 'SELECT ajustar_inventario($1,$2,$3,$4)', [nuevo, 5, 0, 99], 400)
  expect(bad.message).toContain('Recargue')
  expect((await query(page.request, 'SELECT count(*)::int n FROM inventario WHERE producto_id=$1', [nuevo])).rows[0].n).toBe(0)
  casos.push({ id: 'IN-03', entrada: 'Sin inventario y esperado distinto de NULL', esperado: 'Rechazo sin inicializar', obtenido: bad.message, estado: 'Aprobado' })
  const created = await query(page.request, 'SELECT ajustar_inventario($1,$2,$3,$4) r', [nuevo, 5, 0, null])
  expect(created.rows[0].r.stock_actual).toBe(5)
  casos.push({ id: 'IN-04', entrada: 'Sin inventario y esperado NULL', esperado: 'Crear inventario con cinco unidades', obtenido: 'Stock inicializado en 5', estado: 'Aprobado' })
  const vendedor = await page.request.put(`${api}/api/inventario/${b.producto.id}`, { headers: b.vendedor, data: { stock_actual: 15, stock_minimo: 5, stock_esperado: stock } })
  expect(vendedor.status()).toBe(403)
  casos.push({ id: 'IN-05', entrada: 'Vendedor intenta ajustar inventario', esperado: 'Acceso denegado', obtenido: 'HTTP 403', estado: 'Aprobado' })
  await loginUi(page, 'admin@example.test'); await page.goto('/operacion/inventario')
  const fila = page.getByRole('row').filter({ hasText: `#${b.producto.id}` }).filter({ hasText: b.producto.nombre })
  await fila.getByRole('button', { name: 'Ajustar', exact: true }).click()
  await page.getByLabel('Stock actual', { exact: true }).fill('15')
  await page.getByLabel('Mínimo para alerta').fill('5')
  await page.getByRole('button', { name: 'Guardar stock', exact: true }).click()
  await expect(fila).toContainText('15')
  expect((await query(page.request, 'SELECT stock_actual FROM inventario WHERE producto_id=$1', [b.producto.id])).rows[0].stock_actual).toBe(15)
  casos.push({ id: 'IN-06', entrada: 'Administrador ajusta de stock vigente a 15', esperado: 'Actualizar a 15 unidades', obtenido: 'Stock 15 confirmado en base temporal e interfaz', estado: 'Aprobado' })
  await attach(info, 'Ajustar inventario', casos)
})
