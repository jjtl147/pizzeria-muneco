import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const herramientas = createRequire((process.env.TEST_TOOLS_PATH || '/tmp/muneco-verificacion') + '/package.json')
const { PGlite } = herramientas('@electric-sql/pglite')
const raiz = new URL('../../', import.meta.url)
const db = new PGlite()
try {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;')
  for (const archivo of ['schema.sql', 'migrations/001_operaciones_atomicas.sql', 'tests/operaciones_atomicas.sql']) {
    await db.exec(await readFile(new URL(archivo, raiz), 'utf8'))
  }
  await db.exec("INSERT INTO usuarios(nombre,email,password_hash,rol) VALUES('Admin previo','previo@test.invalid','hash','ADMINISTRADOR')")
  await db.exec(await readFile(new URL('migrations/002_roles_tamanos_operacion.sql', raiz), 'utf8'))
  const { rows } = await db.query("SELECT roles FROM usuarios WHERE email='previo@test.invalid'")
  if (!rows[0].roles.includes('ADMINISTRADOR')) throw Error('El administrador previo perdió su rol.')
  await db.exec(await readFile(new URL('tests/roles_operacion.sql', raiz), 'utf8'))
  for (const archivo of ['tests/e2e/auth_schema.sql', 'migrations/003_supabase_auth.sql',
    'migrations/004_imagenes_storage.sql', 'tests/supabase_auth.sql']) {
    await db.exec(await readFile(new URL(archivo, raiz), 'utf8'))
  }
  // La limpieza debe conservar exactamente los datos de las ocho tablas,
  // excluyendo únicamente el campo obsoleto que se elimina.
  const tablas = ['usuarios', 'categorias', 'productos', 'inventario', 'pedidos',
    'detalle_pedidos', 'ventas', 'historial_estados']
  async function snapshot() {
    const datos = {}
    for (const tabla of tablas) {
      datos[tabla] = (await db.query(`SELECT to_jsonb(t)-'rol'-'receta_version'-'insumos_reservados' AS dato FROM ${tabla} t ORDER BY id`)).rows
    }
    return JSON.stringify(datos)
  }
  const antes = await snapshot()
  await db.exec(await readFile(new URL('migrations/005_eliminar_rol_heredado.sql', raiz), 'utf8'))
  if (antes !== await snapshot()) throw Error('La limpieza modificó datos vigentes.')
  const columnas = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='usuarios'")).rows.map(r => r.column_name)
  if (columnas.includes('rol') || !['roles', 'auth_user_id', 'password_hash'].every(c => columnas.includes(c))) {
    throw Error('La limpieza dejó columnas incorrectas.')
  }
  // Probar permisos/último administrador y el trigger de Auth con el esquema limpio.
  for (const archivo of ['tests/roles_operacion.sql', 'tests/supabase_auth.sql']) {
    await db.exec(await readFile(new URL(archivo, raiz), 'utf8'))
  }
  const legado = await db.query("INSERT INTO pedidos(total,direccion_entrega) VALUES(0,'Pedido anterior a insumos') RETURNING id")
  const antesInsumos = await snapshot()
  await db.exec(await readFile(new URL('migrations/006_insumos_recetas.sql', raiz), 'utf8'))
  if (antesInsumos !== await snapshot()) throw Error('006 modificó datos operativos anteriores.')
  const marca = await db.query('SELECT insumos_reservados FROM pedidos WHERE id=$1', [legado.rows[0].id])
  if (marca.rows[0].insumos_reservados !== null) throw Error('Se asumió una reserva de insumos histórica.')
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/insumos_recetas.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  await db.exec(await readFile(new URL('migrations/007_pizza_especial.sql', raiz), 'utf8'))
  await db.exec(await readFile(new URL('tests/insumos_recetas.sql', raiz), 'utf8'))
  await db.exec(await readFile(new URL('migrations/008_proveedores.sql', raiz), 'utf8'))
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/proveedores.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  await db.exec(await readFile(new URL('migrations/009_notas_venta.sql', raiz), 'utf8'))
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/notas_venta.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  const antesObservaciones = await db.query('SELECT to_jsonb(p) AS dato FROM pedidos p ORDER BY id')
  await db.exec(await readFile(new URL('migrations/010_observaciones_pedido.sql', raiz), 'utf8'))
  const despuesObservaciones = await db.query("SELECT to_jsonb(p)-'observaciones' AS dato FROM pedidos p ORDER BY id")
  if (JSON.stringify(antesObservaciones.rows) !== JSON.stringify(despuesObservaciones.rows)) throw Error('010 modificó pedidos anteriores.')
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/observaciones_pedido.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  const historico = await db.query("INSERT INTO pedidos(total,direccion_entrega,estado,metodo_pago) VALUES(0,'Histórico de prueba','ENTREGADO','TARJETA') RETURNING id")
  const historicoId = historico.rows[0].id
  await db.query("INSERT INTO ventas(pedido_id,total,metodo_pago) VALUES($1,0,'TARJETA')", [historicoId])
  const antesMetodos = await snapshot()
  await db.exec(await readFile(new URL('migrations/011_metodos_pago.sql', raiz), 'utf8'))
  if (antesMetodos !== await snapshot()) throw Error('011 modificó datos históricos.')
  await db.query("UPDATE pedidos SET metodo_pago=metodo_pago,observaciones='Conservado' WHERE id=$1", [historicoId])
  if ((await db.query('SELECT metodo_pago FROM pedidos WHERE id=$1', [historicoId])).rows[0].metodo_pago !== 'TARJETA') throw Error('Se alteró el método histórico.')
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/metodos_pago.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  const antesCupones = await db.query('SELECT to_jsonb(p) AS dato FROM pedidos p ORDER BY id')
  await db.exec(await readFile(new URL('migrations/012_cupones.sql', raiz), 'utf8'))
  await db.exec(await readFile(new URL('migrations/013_reportes_decisiones.sql', raiz), 'utf8'))
  await db.exec(await readFile(new URL('migrations/014_combinadas_recetas_automaticas.sql', raiz), 'utf8'))
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/pizza_especial.sql', raiz), 'utf8'))
  await db.exec('RESET ROLE;')
  await db.exec(await readFile(new URL('tests/reportes_decisiones.sql', raiz), 'utf8'))
  const despuesCupones = await db.query("SELECT to_jsonb(p)-'cupon_id'-'cupon_codigo'-'cupon_porcentaje'-'descuento' AS dato FROM pedidos p ORDER BY id")
  if (JSON.stringify(antesCupones.rows) !== JSON.stringify(despuesCupones.rows)) throw Error('012 modificó pedidos anteriores.')
  await db.exec('SET ROLE service_role;')
  await db.exec(await readFile(new URL('tests/cupones.sql', raiz), 'utf8'))
  await db.exec(await readFile(new URL('tests/notas_venta.sql', raiz), 'utf8'))
  console.log('Migraciones 001–014, conservación de datos, roles, stock, ventas, Auth, insumos, recetas, proveedores, notas, observaciones, métodos de pago, cupones y reportes: OK')
} finally { await db.close() }
