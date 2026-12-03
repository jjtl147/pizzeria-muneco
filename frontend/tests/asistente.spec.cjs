const { test, expect } = require('./fixtures.cjs')

test('chat web: proveedor simulado, conversación, cuota y reinicio', async ({ page }) => {
  const errores = []
  page.on('pageerror', (error) => errores.push(error.message))
  // Solo los servicios de IA y la configuración se simulan en el navegador.
  // Login, roles y las demás rutas siguen pasando por Flask aislado.
  await page.route('**/api/integraciones', (route) => route.fulfill({ json: { status: 'success', data: {
    asistente: true, proveedor: 'GroqCloud', telegram: false, consultas_telegram: false,
  } } }))
  const peticiones = []
  await page.route('**/api/asistente', async (route) => {
    peticiones.push(route.request().postDataJSON())
    await route.fulfill(peticiones.length === 1
      ? { json: { status: 'success', respuesta: 'No hay insumos registrados. Regístralos mediante la interfaz.' } }
      : { status: 503, json: { status: 'error', mensaje: 'Se alcanzó el límite de consultas o tokens de GroqCloud. Espere antes de volver a consultar.' } })
  })
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('admin@example.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Prueba123!')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.getByRole('link', { name: 'Asistente', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Asistente del negocio' })).toBeVisible()
  await page.getByRole('button', { name: '¿Qué insumos tienen stock bajo?', exact: true }).click()
  await expect(page.getByLabel('Tu consulta')).toHaveValue('¿Qué insumos tienen stock bajo?')
  await page.getByRole('button', { name: 'Enviar consulta', exact: true }).click()
  await expect(page.getByText('No hay insumos registrados. Regístralos mediante la interfaz.')).toBeVisible()
  await expect(page.getByLabel('Tu consulta')).toHaveValue('')
  await page.getByLabel('Tu consulta').fill('¿Y las ventas de hoy?')
  await page.getByRole('button', { name: 'Enviar consulta', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('límite de consultas')
  expect(peticiones[1].mensajes.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  await page.getByRole('button', { name: 'Nueva conversación', exact: true }).click()
  await expect(page.getByText('No hay insumos registrados. Regístralos mediante la interfaz.')).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByLabel('Tu consulta')).toHaveValue('')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '/tmp/muneco-asistente-mobile.png', fullPage: true })
  expect(errores).toEqual([])
})
