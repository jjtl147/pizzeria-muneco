// Comprueba el diagnóstico contra esquemas parciales y completos, siempre temporales.
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const require=createRequire((process.env.TEST_TOOLS_PATH||'/tmp/muneco-verificacion')+'/package.json')
const { PGlite }=require('@electric-sql/pglite')
const root=new URL('../../',import.meta.url)
const db=new PGlite()
const informe=await readFile(new URL('diagnosticos/verificar_migraciones.sql',root),'utf8')
const scripts=[
 '001_operaciones_atomicas.sql','002_roles_tamanos_operacion.sql','003_supabase_auth.sql',
 '004_imagenes_storage.sql','005_eliminar_rol_heredado.sql','006_insumos_recetas.sql',
 '007_pizza_especial.sql','008_proveedores.sql','009_notas_venta.sql',
 '010_observaciones_pedido.sql','011_metodos_pago.sql','012_cupones.sql',
 '013_reportes_decisiones.sql','014_combinadas_recetas_automaticas.sql']
try {
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;')
 await db.exec(await readFile(new URL('tests/e2e/auth_schema.sql',root),'utf8'))
 await db.exec(await readFile(new URL('schema.sql',root),'utf8'))
 for(let etapa=0;etapa<=scripts.length;etapa++){
  if(etapa)await db.exec(await readFile(new URL('migrations/'+scripts[etapa-1],root),'utf8'))
  const rows=(await db.query(informe)).rows
  if(rows.length!==scripts.length)throw Error('El diagnóstico no devolvió todas las migraciones.')
  rows.forEach((row,i)=>{
   const esperado=i<etapa
   if(row.estado.startsWith('OK')!==esperado)throw Error(`Etapa ${etapa}, migración ${row.migracion}: ${row.estado}. ${row.pendientes}`)
  })
 }
 await db.exec('ALTER TABLE public.pedidos DISABLE TRIGGER pedidos_metodo_pago_valido;')
 const row=(await db.query(informe)).rows.find(r=>r.migracion==='011')
 if(!row.estado.startsWith('REVISAR')||!row.pendientes.includes('Trigger de pago'))throw Error('No se detectó el trigger deshabilitado.')
 console.log('Diagnóstico verificado en 15 estados de migración y con trigger 011 deshabilitado: OK')
} finally {await db.close()}
