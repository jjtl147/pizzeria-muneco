const { test, expect } = require('./fixtures.cjs')

function fechaBolivia() {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz',
    year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  return ['year', 'month', 'day'].map((tipo) => partes.find((p) => p.type === tipo).value).join('-')
}

test('recetas, reserva al confirmar, conflicto de stock, devolución y consumo semanal', async ({ page }) => {
  const api = 'http://127.0.0.1:5059'
  const errores = []
  page.on('pageerror', (error) => errores.push(error.message))
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('admin@example.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Prueba123!')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Panel operativo' })).toBeVisible()
  const token = await page.evaluate(() => sessionStorage.getItem('muneco_token'))
  const headers = { Authorization: `Bearer ${token}` }

  await page.getByRole('link', { name: 'Insumos', exact: true }).click()
  async function crearInsumo(nombre, stock, minimo) {
    await page.getByLabel('Nombre del insumo').fill(nombre)
    await page.getByLabel('Unidad de medida').selectOption('kg')
    await page.getByLabel('Stock disponible', { exact: true }).fill(stock)
    await page.getByLabel('Stock mínimo del insumo').fill(minimo)
    await page.getByRole('button', { name: 'Guardar insumo', exact: true }).click()
    await expect(page.getByText('Insumo guardado correctamente.')).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: nombre })).toBeVisible()
  }
  await crearInsumo('Harina E2E', '10', '2')
  await crearInsumo('Queso E2E', '5', '1')
  async function leerInsumos() {
    return (await (await page.request.get(`${api}/api/insumos`, { headers })).json()).data
  }
  let insumos = await leerInsumos()
  const harina = insumos.find((i) => i.nombre === 'Harina E2E')
  const queso = insumos.find((i) => i.nombre === 'Queso E2E')
  const respuesta = await page.request.post(`${api}/api/productos`, { headers,
    data: { nombre: 'Pizza con receta E2E', tamano: 'Personal', precio: 20, stock_inicial: 10 } })
  expect(respuesta.status()).toBe(201)
  const producto = (await respuesta.json()).data

  await page.getByRole('link', { name: 'Recetas', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'Pizza con receta E2E' }).getByRole('button', { name: 'Editar receta' }).click()
  await page.getByRole('button', { name: 'Añadir insumo a receta' }).click()
  await page.getByLabel('Insumo 1', { exact: true }).selectOption(String(harina.id))
  await page.getByLabel('Cantidad por producto (kg)').fill('0.250')
  await page.getByRole('button', { name: 'Añadir insumo a receta' }).click()
  await page.getByLabel('Insumo 2', { exact: true }).selectOption(String(queso.id))
  await page.locator('#receta-cantidad-1').fill('0.150')
  await page.getByRole('button', { name: 'Guardar receta', exact: true }).click()
  await expect(page.getByText('Receta guardada correctamente.')).toBeVisible()

  const loginCliente = await page.request.post(`${api}/api/auth/login`, {
    data: { email: 'cliente@example.test', password: 'Prueba123!' } })
  expect(loginCliente.status()).toBe(200)
  const cliente = { Authorization: `Bearer ${(await loginCliente.json()).token}` }
  async function pedir(cantidad = 1) {
    return page.request.post(`${api}/api/pedidos`, { headers: cliente,
      data: { modalidad: 'PARA_LLEVAR', items: [{ producto_id: producto.id, cantidad }] } })
  }
  await page.getByRole('link', { name: 'Insumos', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'Harina E2E' }).getByRole('button', { name: 'Editar insumo' }).click()
  await expect(page.getByLabel('Unidad de medida')).toBeDisabled()
  const pedido = await pedir(2)
  expect(pedido.status()).toBe(201)
  const id = (await pedido.json()).data.pedido.id
  await page.getByRole('button', { name: 'Guardar insumo', exact: true }).click()
  await expect(page.getByText('El insumo cambió. Recargue los datos antes de guardar.')).toBeVisible()
  insumos = await leerInsumos()
  expect(Number(insumos.find((i) => i.id === harina.id).stock_actual)).toBe(9.5)
  expect(Number(insumos.find((i) => i.id === queso.id).stock_actual)).toBe(4.7)

  // La devolución usa la instantánea del pedido, aunque se edite la receta.
  const recetaNueva = await page.request.put(`${api}/api/recetas/${producto.id}`, { headers,
    data: { version: 1, items: [{ insumo_id: harina.id, cantidad: '1' }, { insumo_id: queso.id, cantidad: '0.150' }] } })
  expect(recetaNueva.status()).toBe(200)
  for (let i = 0; i < 2; i++) {
    expect((await page.request.put(`${api}/api/pedidos/${id}/estado`, { headers, data: { estado: 'CANCELADO' } })).status()).toBe(200)
  }
  insumos = await leerInsumos()
  expect(Number(insumos.find((i) => i.id === harina.id).stock_actual)).toBe(10)
  expect(Number(insumos.find((i) => i.id === queso.id).stock_actual)).toBe(5)

  const entregado = await pedir()
  expect(entregado.status()).toBe(201)
  const entregadoId = (await entregado.json()).data.pedido.id
  for (const estado of ['EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO']) {
    expect((await page.request.put(`${api}/api/pedidos/${entregadoId}/estado`, { headers, data: { estado } })).status()).toBe(200)
  }
  expect((await pedir()).status()).toBe(201)
  await page.getByRole('link', { name: 'Consumo de insumos', exact: true }).click()
  await expect(page.getByText('Selecciona una fecha para consultar el consumo semanal.')).toBeVisible()
  await page.getByLabel('Una fecha de la semana').fill(fechaBolivia())
  await page.getByRole('button', { name: 'Consultar consumo', exact: true }).click()
  const fila = page.getByRole('row').filter({ hasText: 'Harina E2E' })
  await expect(fila.locator('td').nth(2)).toHaveText('1')
  await expect(fila.locator('td').nth(3)).toHaveText('1')
  await page.getByRole('button', { name: 'Limpiar consulta', exact: true }).click()
  await expect(fila).toHaveCount(0)

  // Un pedido sin insumo suficiente no deja descontado el producto terminado.
  insumos = await leerInsumos()
  const actual = insumos.find((i) => i.id === queso.id)
  expect((await page.request.put(`${api}/api/insumos/${queso.id}`, { headers,
    data: { ...actual, stock_actual: '0.1' } })).status()).toBe(200)
  const antes = await (await page.request.get(`${api}/api/productos/${producto.id}`)).json()
  const fallido = await pedir()
  expect(fallido.status()).toBe(400)
  expect((await fallido.json()).mensaje).toContain('Queso E2E')
  const despues = await (await page.request.get(`${api}/api/productos/${producto.id}`)).json()
  expect(despues).toEqual(antes)
  expect((await page.request.get(`${api}/api/insumos`, { headers: cliente })).status()).toBe(403)
  // Revisar los formularios y sus tablas en móvil, sin desbordar el documento.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/operacion/insumos')
  await expect(page.getByRole('row').filter({ hasText: 'Harina E2E' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '/tmp/muneco-insumos-mobile.png', fullPage: true })
  await page.goto('/operacion/recetas')
  await page.getByRole('row').filter({ hasText: 'Pizza con receta E2E' }).getByRole('button', { name: 'Editar receta' }).click()
  await expect(page.getByLabel('Insumo 1', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '/tmp/muneco-recetas-mobile.png', fullPage: true })
  expect(errores).toEqual([])
})
