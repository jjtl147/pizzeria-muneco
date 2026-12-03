const { createRequire } = require('node:module')
const herramientas = createRequire(process.env.TEST_TOOLS_PATH + '/package.json')
const base = herramientas('@playwright/test')

// Cada recorrido empieza con datos propios; no depende del orden de archivos.
const test = base.test.extend({
  datosAislados: [async ({ request }, use) => {
    const r = await request.post('http://127.0.0.1:5059/__test/reiniciar')
    base.expect(r.status()).toBe(200)
    await use()
  }, { auto: true }],
  evidenciaVisual: [async ({ page }, use, testInfo) => {
    await use()
    if (process.env.EVIDENCE_DIR && !page.isClosed()) {
      const captura = testInfo.outputPath('estado-final.png')
      await page.screenshot({ path: captura, fullPage: true, animations: 'disabled' })
      await testInfo.attach('Estado final del recorrido', { path: captura, contentType: 'image/png' })
    }
  }, { auto: true }],
})
module.exports = { test, expect: base.expect }
