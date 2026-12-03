const { test, expect } = require('./fixtures.cjs')

test('recuperación con token_hash, URL de retorno general y rechazo de enlace usado', async ({ page }) => {
  const api = 'http://127.0.0.1:5059'
  const email = 'recuperacion-hash@example.test'
  expect((await page.request.post(`${api}/api/auth/registro`, { data: {
    nombre: 'Recuperación hash', email, password: 'Anterior123!',
  } })).status()).toBe(202)
  await page.request.post(`${api}/api/auth/recuperar`, { data: { email } })
  const enlace = await (await page.request.get(`${api}/__test/enlace/${email}:hash`)).json()
  // Simula que Supabase regresa a Site URL en vez de a /restablecer.
  const verificaciones = []
  page.on('request', (r) => { if (r.url().endsWith('/api/auth/verificar-enlace')) verificaciones.push(r) })
  await page.goto(enlace.url.replace('/restablecer?', '/?'))
  await expect(page.getByRole('button', { name: 'Guardar contraseña' })).toBeVisible()
  await expect(page).toHaveURL(/\/restablecer$/)
  expect(verificaciones).toHaveLength(1)
  const tokenOriginal = await page.evaluate(() => {
    const s = JSON.parse(sessionStorage.getItem('muneco_sesion'))
    s.expires_at = 1
    sessionStorage.setItem('muneco_sesion', JSON.stringify(s))
    return s.token
  })
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('NuevaHash123!')
  await page.getByLabel('Repetir contraseña').fill('NuevaHash123!')
  const guardado = page.waitForRequest((r) => r.url().endsWith('/api/auth/password'))
  await page.getByRole('button', { name: 'Guardar contraseña' }).click()
  expect((await guardado).headers().authorization).not.toBe(`Bearer ${tokenOriginal}`)
  await expect(page.getByText('Contraseña actualizada. Inicia sesión con la nueva contraseña.')).toBeVisible()
  const login = await page.request.post(`${api}/api/auth/login`, { data: { email, password: 'NuevaHash123!' } })
  expect(login.status()).toBe(200)
  await page.goto(enlace.url)
  await expect(page.getByText('El enlace venció o no es válido. Solicita uno nuevo.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar contraseña' })).toHaveCount(0)
})

test('CAPTCHA bloquea envío sin resolver, envía token y se reinicia tras un rechazo', async ({ page }) => {
  await page.route('**/api/auth/config', (route) => route.fulfill({ json: {
    captcha: { habilitado: true, proveedor: 'turnstile', site_key: 'prueba-publica' },
  } }))
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', (route) => route.fulfill({
    contentType: 'application/javascript', body: `window.turnstile = {
      render: function(el, options) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Resolver verificación de prueba';
        b.onclick = () => options.callback('token-de-prueba'); el.appendChild(b); return b;
      }, remove: function(b) { b.remove(); }
    };`,
  }))
  const solicitudes = []
  await page.route('**/api/auth/login', (route) => {
    solicitudes.push(route.request().postDataJSON())
    return route.fulfill({ status: 401, json: { mensaje: 'Credenciales incorrectas de prueba.' } })
  })
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('captcha@example.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Prueba123!')
  const enviar = page.getByRole('button', { name: 'Iniciar sesión', exact: true })
  await expect(enviar).toBeDisabled()
  await page.getByRole('button', { name: 'Resolver verificación de prueba' }).click()
  await expect(enviar).toBeEnabled()
  await enviar.click()
  await expect(page.getByText('Credenciales incorrectas de prueba.')).toBeVisible()
  await expect(enviar).toBeDisabled()
  expect(solicitudes).toHaveLength(1)
  expect(solicitudes[0].captcha_token).toBe('token-de-prueba')
  await page.getByRole('button', { name: 'Resolver verificación de prueba' }).click()
  await expect(enviar).toBeEnabled()
})
