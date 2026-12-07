import { useRef, useState } from 'react'
import { Alert, Badge, Button, Form, Table, Card } from 'react-bootstrap'
import { Link } from 'react-router-dom'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'
import { dinero, nombreProducto } from '../../utils/formato'
import ConfigurarEspecial from './ConfigurarEspecial'
const inicial = { nombre: '', descripcion: '', precio: '', tamano: '', imagen: '', categoria_id: '', stock_inicial: 0, activo: true }
export default function Productos() {
  const [especial, setEspecial] = useState(null)
  const [pagina, setPagina] = useState(1)
  const consulta = useConsulta(`/api/admin/productos?pagina=${pagina}`)
  const categorias = useConsulta('/api/categorias')
  const [form, setForm] = useState(inicial)
  const [id, setId] = useState(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [origen, setOrigen] = useState('')
  const campoTamano = useRef(null)
  const precioCalculado = Boolean(id && form.especial && form.especial.regla_precio !== 'FIJO')
  async function subirImagen(e) {
    const archivo = e.target.files?.[0]
    if (!archivo) return
    if (archivo.size > 5 * 1024 * 1024) { setError('La imagen admite como máximo 5 MB.'); e.target.value = ''; return }
    setOcupado(true); setError('')
    const datos = new FormData(); datos.append('imagen', archivo)
    try {
      const { data } = await api.post('/api/productos/imagen', datos)
      setForm((actual) => ({ ...actual, imagen: data.url }))
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false); e.target.value = '' }
  }
  function editar(p) { setId(p.id); setOrigen(''); setForm({ ...inicial, ...p, categoria_id: p.categoria_id || '', tamano: p.tamano || '', descripcion: p.descripcion || '', imagen: p.imagen || '' }); setError(''); campoTamano.current?.focus() }
  function limpiar() { setId(null); setOrigen(''); setForm(inicial); setError('') }
  function agregarTamano(p) {
    setId(null); setOrigen(p.nombre); setError('')
    setForm({ ...inicial, nombre: p.nombre, descripcion: p.descripcion || '',
      imagen: p.imagen || '', categoria_id: p.categoria_id || '' })
    campoTamano.current?.focus()
  }
  async function guardar(e) {
    e.preventDefault(); setError('')
    if (origen && !form.tamano.trim()) { setError('Indica el tamaño de la nueva opción.'); return }
    setOcupado(true)
    const datos = { ...form, precio: Number(form.precio), categoria_id: form.categoria_id ? Number(form.categoria_id) : null, stock_inicial: Number(form.stock_inicial) }
    delete datos.id; delete datos.creado_en
    if (precioCalculado) delete datos.precio
    try {
      if (id) await api.put(`/api/productos/${id}`, datos)
      else await api.post('/api/productos', datos)
      limpiar(); consulta.recargar()
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  async function desactivar(p) {
    if (!window.confirm(`¿Desactivar ${nombreProducto(p)}?`)) return
    setOcupado(true); setError('')
    try { await api.delete(`/api/productos/${p.id}`); consulta.recargar() } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  return <><h2 className="h4">Productos y tamaños</h2><p>Crea una opción por tamaño, con su propio precio y stock.</p>
    <Alert variant="info">Después de crear el producto, modifica sus existencias en <Link to="/operacion/inventario">Inventario → Ajustar</Link>.
      {' '}Relaciona sus ingredientes en <Link to="/operacion/recetas">Configurar recetas</Link>. Cada producto y tamaño tiene su propia receta.
      {' '}Desactivar retira el producto del menú y conserva su historial; puedes reactivarlo con Editar.</Alert>
    {error && <Alert variant="danger">{error}</Alert>}
    <Card className="mb-4"><Card.Body><h3 className="h5">{id ? `Editar producto #${id}` : origen ? `Nuevo tamaño de ${origen}` : 'Nuevo producto'}</h3>
      {origen && <p>Completa el tamaño, su precio y su stock inicial. Conserva el nombre y la categoría para que aparezca junto a los otros tamaños en el menú. Configura su receta en Recetas.</p>}
      <Form onSubmit={guardar}><fieldset disabled={ocupado} className="row g-3">
        {Object.entries({ nombre: 'Nombre de pizza o producto', tamano: origen ? 'Tamaño' : 'Tamaño (opcional)', precio: 'Precio', descripcion: 'Descripción', imagen: 'URL de imagen' }).map(([campo, etiqueta]) =>
          <Form.Group className="col-md-6" key={campo} controlId={`producto-${campo}`}><Form.Label>{etiqueta}</Form.Label>
            {campo === 'precio' && precioCalculado ? <>
              <p className="form-control-plaintext mb-0">{form.especial.regla_precio === 'PROMEDIO' ? 'Promedio de los sabores elegidos' : 'Precio del sabor más caro'}</p>
              <Form.Text>El precio se calcula al elegir los sabores. Para editar un precio fijo, cambia primero la regla en «Configurar especial».</Form.Text>
            </> : <>
              <Form.Control type={campo === 'precio' ? 'number' : campo === 'imagen' ? 'url' : 'text'} required={['nombre', 'precio'].includes(campo) || (campo === 'tamano' && Boolean(origen))}
                ref={campo === 'tamano' ? campoTamano : undefined}
                min={campo === 'precio' ? 0 : undefined} step={campo === 'precio' ? '0.01' : undefined}
                maxLength={campo === 'nombre' ? 100 : campo === 'tamano' ? 40 : undefined}
                value={form[campo]} onWheel={campo === 'precio' ? (e) => e.currentTarget.blur() : undefined}
                onChange={(e) => setForm({ ...form, [campo]: e.target.value })} />
              {campo === 'precio' && <Form.Text>Si después configuras «Promedio» o «Mayor», este precio dejará de usarse para cobrar la pizza combinada.</Form.Text>}
              {campo === 'tamano' && <Form.Text>{origen ? 'Cada tamaño tiene su propio precio y sus propias existencias.' : 'Escribe el tamaño que vende la pizzería. Si lo dejas vacío, el producto no mostrará un selector de tamaño en el menú.'}</Form.Text>}
            </>}
          </Form.Group>)}
        <Form.Group className="col-md-6" controlId="producto-archivo"><Form.Label>Subir foto del producto</Form.Label>
          <Form.Control type="file" accept="image/jpeg,image/png,image/webp" onChange={subirImagen} />
          <Form.Text>JPEG, PNG o WebP, hasta 5 MB. Después guarda el producto para asociar la foto.</Form.Text>
        </Form.Group>
        <Form.Group className="col-md-6" controlId="producto-categoria"><Form.Label>Categoría</Form.Label>
          <Form.Select value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}><option value="">Sin categoría</option>
            {categorias.data.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            {form.categoria_id && !categorias.data.some((c) => c.id === Number(form.categoria_id)) && <option value={form.categoria_id}>Categoría actual (inactiva)</option>}
          </Form.Select></Form.Group>
        {!id && <Form.Group className="col-md-6" controlId="producto-stock"><Form.Label>Stock inicial</Form.Label>
          <Form.Control type="number" min="0" step="1" required value={form.stock_inicial} onChange={(e) => setForm({ ...form, stock_inicial: e.target.value })} /></Form.Group>}
        {id && <Form.Check id="producto-activo" className="ms-3" label="Producto activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />}
        <div className="d-flex gap-2"><Button type="submit">{ocupado ? 'Guardando...' : 'Guardar'}</Button><Button variant="outline-secondary" onClick={limpiar}>Limpiar formulario</Button></div>
      </fieldset></Form></Card.Body></Card>
    {especial && <ConfigurarEspecial key={especial.id} producto={especial} cerrar={() => setEspecial(null)}
      guardada={() => { setEspecial(null); consulta.recargar() }} />}
    <EstadoConsulta {...consulta} />
    {consulta.data.some((p) => !p.tamano?.trim()) && <Alert variant="warning">Hay productos en esta página sin tamaño asignado. Si se venden por tamaño, pulsa Editar para completar el de la opción actual; después podrás agregar otros tamaños con su propio precio y stock. Los productos que no requieren tamaño pueden conservar el campo vacío.</Alert>}
    <Table responsive striped><thead><tr><th>Código</th><th>Producto</th><th>Tamaño</th><th>Precio</th><th>Activo</th><th>Acciones</th></tr></thead><tbody>
      {consulta.data.map((p) => <tr key={p.id}><td>#{p.id}</td><td>{p.nombre}{p.especial && <Badge className="ms-2">Configurable</Badge>}</td><td>{p.tamano?.trim() ? <Badge bg="secondary">{p.tamano}</Badge> : <span className="text-secondary">Sin tamaño asignado</span>}</td><td>{p.especial?.regla_precio === 'PROMEDIO' ? 'Promedio de sabores' : p.especial?.regla_precio === 'MAYOR' ? 'Según el sabor más caro' : dinero(p.precio)}</td><td>{p.activo ? 'Sí' : 'No'}</td>
        <td><div className="d-flex gap-2 flex-wrap"><Button size="sm" disabled={ocupado} onClick={() => editar(p)}>Editar</Button>
          {p.tamano?.trim() && <Button size="sm" variant="outline-primary" disabled={ocupado} onClick={() => agregarTamano(p)}>Agregar tamaño</Button>}
          {p.tamano?.trim() && <Button size="sm" variant="outline-secondary" disabled={ocupado} onClick={() => setEspecial(p)}>Configurar especial</Button>}
          {p.activo && <Button size="sm" variant="outline-danger" disabled={ocupado} onClick={() => desactivar(p)}>Desactivar</Button>}</div></td></tr>)}
    </tbody></Table><Paginacion pagina={pagina} cambiar={setPagina} {...consulta} />
  </>
}
