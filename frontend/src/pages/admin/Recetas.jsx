import { useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Col, Form, Row, Table } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'
import { nombreProducto } from '../../utils/formato'

function EditorReceta({ producto, cerrar, guardada }) {
  const [items, setItems] = useState([])
  const [insumos, setInsumos] = useState([])
  const [version, setVersion] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [conflicto, setConflicto] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function cargar() {
      try {
        const receta = await api.get(`/api/recetas/${producto.id}`, { signal: controller.signal })
        // Recorrer todas las páginas: la selección no oculta insumos después de los primeros 50.
        const disponibles = []
        let pagina = 1
        let hayMas = true
        while (hayMas) {
          const { data } = await api.get(`/api/insumos?pagina=${pagina}`, { signal: controller.signal })
          disponibles.push(...data.data)
          hayMas = data.hay_mas
          pagina += 1
        }
        if (!controller.signal.aborted) {
          setItems(receta.data.data.items.map((item) => ({ insumo_id: item.insumo_id, cantidad: item.cantidad, es_base: Boolean(item.es_base) })))
          setVersion(receta.data.data.receta_version)
          setInsumos(disponibles)
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(mensajeError(err))
      } finally { if (!controller.signal.aborted) setCargando(false) }
    }
    cargar()
    return () => controller.abort()
  }, [producto.id])

  function cambiar(indice, campo, valor) {
    setItems(items.map((item, i) => i === indice ? { ...item, [campo]: valor } : item))
  }

  async function guardar(evento) {
    evento.preventDefault()
    setOcupado(true)
    setError('')
    try {
      await api.put(`/api/recetas/${producto.id}`, { version,
        items: items.map((item) => ({ insumo_id: Number(item.insumo_id), cantidad: item.cantidad, es_base: Boolean(item.es_base) })) })
      guardada()
    } catch (err) {
      setError(mensajeError(err))
      if (err.response?.status === 409) setConflicto(true)
    } finally { setOcupado(false) }
  }

  return <Card className="mb-4"><Card.Body>
    <h3 className="h5">Receta de {nombreProducto(producto)} · #{producto.id}</h3>
    <p>Indica cuánto insumo necesita <strong>una unidad de este producto y tamaño</strong>.</p>
    <p className="small text-secondary">Para sabores combinables, marca masa, salsa y otros ingredientes que ya incluye la base de la especial. Una pizza normal usa toda su receta; la especial usa su propia base más las porciones de ingredientes sin esa marca.</p>
    {error && <Alert variant="danger">{error}{conflicto && ' Cierra la edición y abre de nuevo la receta para cargar la versión vigente.'}</Alert>}
    {cargando && <p role="status">Cargando receta e insumos...</p>}
    {!cargando && version !== null && <Form onSubmit={guardar}><fieldset disabled={ocupado || conflicto}>
      {items.map((item, indice) => {
        const insumo = insumos.find((i) => i.id === Number(item.insumo_id))
        return <Row className="g-2 mb-3 align-items-end" key={indice}>
          <Form.Group as={Col} md={6} controlId={`receta-insumo-${indice}`}><Form.Label>Insumo {indice + 1}</Form.Label>
            <Form.Select required value={item.insumo_id} onChange={(e) => cambiar(indice, 'insumo_id', e.target.value)}>
              <option value="">Seleccionar insumo</option>
              {insumos.map((i) => <option key={i.id} value={i.id} disabled={!i.activo}>{i.nombre} ({i.unidad}){!i.activo ? ' — Inactivo' : ''}</option>)}
            </Form.Select>
          </Form.Group>
          <Form.Group as={Col} md={4} controlId={`receta-cantidad-${indice}`}><Form.Label>Cantidad por producto {insumo ? `(${insumo.unidad})` : ''}</Form.Label>
            <Form.Control type="number" min="0.001" max="999999999.999" step="0.001" required value={item.cantidad} onChange={(e) => cambiar(indice, 'cantidad', e.target.value)} />
          </Form.Group>
          <Col xs={12}><Form.Check id={`receta-base-${indice}`} label={`Base común del sabor (ingrediente ${indice + 1})`}
            checked={Boolean(item.es_base)} onChange={(e) => cambiar(indice, 'es_base', e.target.checked)} /></Col>
          <Col md={2}><Button variant="outline-danger" className="w-100" aria-label={`Quitar insumo ${indice + 1}`} onClick={() => setItems(items.filter((_, i) => i !== indice))}>Quitar</Button></Col>
        </Row>
      })}
      {items.length === 0 && <Alert variant="info">Este producto no tiene insumos asociados. Guardarlo así no descontará ingredientes.</Alert>}
      <div className="d-flex gap-2 flex-wrap">
        <Button variant="outline-primary" disabled={items.length >= 100 || !insumos.some((i) => i.activo)} onClick={() => setItems([...items, { insumo_id: '', cantidad: '' }])}>Añadir insumo a receta</Button>
        <Button type="submit">{ocupado ? 'Guardando...' : 'Guardar receta'}</Button>
      </div>
    </fieldset></Form>}
    <Button className="mt-3" variant="outline-secondary" disabled={ocupado} onClick={cerrar}>Cerrar edición</Button>
  </Card.Body></Card>
}

export default function Recetas() {
  const [pagina, setPagina] = useState(1)
  const productos = useConsulta(`/api/admin/productos?pagina=${pagina}`)
  const [seleccion, setSeleccion] = useState(null)
  const [mensaje, setMensaje] = useState('')

  return <>
    <h2 className="h4">Recetas por producto y tamaño</h2>
    <p className="text-secondary">Al confirmar un pedido se reservan los insumos de su receta. Si se cancela, se devuelven las cantidades reservadas.</p>
    <Alert variant="info">Los productos sin receta no descuentan insumos. Configura la receta de cada producto elaborado para incluirlo en el control de ingredientes.</Alert>
    <p>Comprueba el código y el estado del producto: una receta pertenece a esa opción, aunque otra tenga el mismo nombre.
      {' '}Las modificaciones se aplican a pedidos nuevos; los ya registrados conservan la receta que tenían al confirmarse.</p>
    {mensaje && <Alert variant="success" role="status">{mensaje}</Alert>}
    {seleccion && <EditorReceta key={seleccion.id} producto={seleccion} cerrar={() => setSeleccion(null)} guardada={() => {
      setSeleccion(null)
      setMensaje('Receta guardada correctamente.')
      productos.recargar()
    }} />}
    <EstadoConsulta {...productos} />
    <Table responsive striped className="align-middle"><thead><tr><th>Código</th><th>Producto</th><th>Estado</th><th>Receta</th><th>Acciones</th></tr></thead>
      <tbody>{productos.data.map((producto) => <tr key={producto.id}>
        <td>#{producto.id}</td><td>{nombreProducto(producto)}</td><td>{producto.activo ? 'Activo' : 'Inactivo'}</td>
        <td><Badge bg={producto.receta_version ? 'success' : 'secondary'}>{producto.receta_version ? 'Revisada' : 'Sin configurar'}</Badge></td>
        <td><Button size="sm" disabled={Boolean(seleccion)} onClick={() => { setSeleccion(producto); setMensaje('') }}>Editar receta</Button></td>
      </tr>)}</tbody>
    </Table>
    <Paginacion pagina={pagina} cambiar={setPagina} {...productos} />
  </>
}
