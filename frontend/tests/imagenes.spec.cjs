const { test, expect } = require('./fixtures.cjs')

test('sube una foto, guarda su URL y la muestra tras recargar el catálogo', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('admin@example.test')
  await page.getByLabel('Contraseña', { exact: true }).fill('Prueba123!')
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click()
  await page.getByRole('link', { name: 'Productos', exact: true }).click()
  await page.getByLabel('Nombre de pizza o producto').fill('Producto con fotografía')
  await page.getByLabel('Precio', { exact: true }).fill('20')
  await page.getByLabel('Stock inicial').fill('3')
  // PNG real de 1×1; solo el proveedor Storage se simula, no la ruta Flask.
  await page.getByLabel('Subir foto del producto').setInputFiles({
    name: 'foto.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'),
  })
  await expect(page.getByLabel('URL de imagen')).toHaveValue(/\/__test\/imagen\/[a-f0-9]+\.png$/)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Producto con fotografía' })).toBeVisible()
  await page.goto('/catalogo')
  await page.reload()
  const foto = page.getByRole('img', { name: 'Producto con fotografía', exact: true })
  await expect(foto).toBeVisible()
  await expect.poll(() => foto.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true)
})
