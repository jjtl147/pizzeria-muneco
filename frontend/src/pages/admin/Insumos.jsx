import { useState } from 'react'
import { Alert, Badge, Button, Card, Col, Form, Row, Table } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'

const inicial = { nombre: '', unidad: 'kg', stock_actual: '', stock_minimo: '', activo: true, proveedor_id: null }
const unidades = { kg: 'Kilogramos (kg)', g: 'Gramos (g)', l: 'Litros (l)', ml: 'Mililitros (ml)', unidad: 'Unidades' }
const cantidad = (valor) => Number(valor).toLocaleString('es-BO', { maximumFractionDigits: 3 })

export default function Insumos() {
  const [pagina, setPagina] = useState(1)
  const consulta = useConsulta(`/api/insumos?pagina=${pagina}`)
  const [paginaProveedor, setPaginaProveedor] = useState(1)
  const proveedores = useConsulta(`/api/proveedores?pagina=${paginaProveedor}`)
  const [seleccion, setSeleccion] = useState(null)
  const [form, setForm] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')

  function limpiar() {
    setSeleccion(null)
    setForm(inicial)
    setError('')
  }

  function editar(insumo) {
    setSeleccion(insumo)
    setForm({ nombre: insumo.nombre, unidad: insumo.unidad, stock_actual: insumo.stock_actual,
      stock_minimo: insumo.stock_minimo, activo: insumo.activo, proveedor_id: insumo.proveedor_id ?? null })
    setError('')
    setMensaje('')
  }

  async function guardar(evento) {
    evento.preventDefault()
    setOcupado(true)
    setError('')
    setMensaje('')
    try {
      if (seleccion) await api.put(`/api/insumos/${seleccion.id}`, { ...form, version: seleccion.version })
      else await api.post('/api/insumos', form)
      limpiar()
      setMensaje('Insumo guardado correctamente.')
      consulta.recargar()
    } catch (err) {
      setError(mensajeError(err))
      if (err.response?.status === 409) {
        // Una reserva de pedido también cambia la versión: exigir volver a editar datos vigentes.
        setSeleccion(null)
        setForm(inicial)
        consulta.recargar()
      }
    } finally { setOcupado(false) }
  }

  return <>
    <h2 className="h4">Inventario de insumos</h2>
    <p className="text-secondary">Registra ingredientes, su unidad de medida y el mínimo para detectar existencias bajas.</p>
    {error && <Alert variant="danger">{error}</Alert>}
    {mensaje && <Alert variant="success" role="status">{mensaje}</Alert>}
    <Card className="mb-4"><Card.Body>
      <h3 className="h5">{seleccion ? `Editar ${seleccion.nombre}` : 'Nuevo insumo'}</h3>
      <Form onSubmit={guardar}><fieldset disabled={ocupado}>
        <Row className="g-3">
          <Form.Group as={Col} md={6} controlId="insumo-nombre"><Form.Label>Nombre del insumo</Form.Label>
            <Form.Control required maxLength={100} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
          </Form.Group>
          <Form.Group as={Col} md={6} controlId="insumo-unidad"><Form.Label>Unidad de medida</Form.Label>
            <Form.Select value={form.unidad} disabled={Boolean(seleccion)} onChange={(e) => setForm({ ...form, unidad: e.target.value })}>
              {Object.entries(unidades).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
            </Form.Select>
            <Form.Text>La receta usará esta misma unidad. Una vez registrado el insumo, su unidad se conserva.</Form.Text>
          </Form.Group>
          <Form.Group as={Col} md={6} controlId="insumo-stock"><Form.Label>Stock disponible</Form.Label>
            <Form.Control type="number" min="0" max="999999999.999" step="0.001" required value={form.stock_actual} onChange={(e) => setForm({ ...form, stock_actual: e.target.value })} />
            <Form.Text>Las cantidades reservadas para pedidos ya están descontadas.</Form.Text>
          </Form.Group>
          <Form.Group as={Col} md={6} controlId="insumo-minimo"><Form.Label>Stock mínimo del insumo</Form.Label>
            <Form.Control type="number" min="0" max="999999999.999" step="0.001" required value={form.stock_minimo} onChange={(e) => setForm({ ...form, stock_minimo: e.target.value })} />
          </Form.Group>
          <Form.Group as={Col} md={12} controlId="insumo-proveedor"><Form.Label>Proveedor principal</Form.Label>
            <Form.Select value={form.proveedor_id ?? ''} onChange={(e) => setForm({ ...form, proveedor_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Sin proveedor</option>
              {form.proveedor_id && !proveedores.data.some((p) => p.id === form.proveedor_id) && <option value={form.proveedor_id}>{seleccion?.proveedores?.nombre || `Proveedor #${form.proveedor_id}`}</option>}
              {proveedores.data.map((p) => <option key={p.id} value={p.id} disabled={!p.activo && p.id !== seleccion?.proveedor_id}>{p.nombre}{!p.activo ? ' (inactivo)' : ''}</option>)}
            </Form.Select>
            <EstadoConsulta {...proveedores} />
            <Paginacion pagina={paginaProveedor} cambiar={setPaginaProveedor} {...proveedores} />
          </Form.Group>
          <Col xs={12}><Form.Check id="insumo-activo" label="Insumo activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} /></Col>
          <Col xs={12} className="d-flex gap-2"><Button type="submit">{ocupado ? 'Guardando...' : 'Guardar insumo'}</Button>
            <Button variant="outline-secondary" onClick={limpiar}>Cancelar edición</Button></Col>
        </Row>
      </fieldset></Form>
    </Card.Body></Card>
    <EstadoConsulta {...consulta} />
    {!consulta.cargando && !consulta.error && consulta.data.length === 0 && <Alert variant="info">Todavía no hay insumos registrados.</Alert>}
    <Table responsive striped className="align-middle"><thead><tr><th>Insumo</th><th>Proveedor</th><th>Unidad</th><th>Disponible</th><th>Mínimo</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{consulta.data.map((insumo) => <tr key={insumo.id}>
        <td>{insumo.nombre}</td><td>{insumo.proveedores?.nombre || 'Sin proveedor'}</td><td>{insumo.unidad}</td><td>{cantidad(insumo.stock_actual)}</td><td>{cantidad(insumo.stock_minimo)}</td>
        <td>{!insumo.activo ? <Badge bg="secondary">Inactivo</Badge> : Number(insumo.stock_actual) === 0 ? <Badge bg="danger">Agotado</Badge>
          : Number(insumo.stock_actual) <= Number(insumo.stock_minimo) ? <Badge bg="warning" text="dark">Stock bajo</Badge> : <Badge bg="success">Disponible</Badge>}</td>
        <td><Button size="sm" disabled={ocupado} onClick={() => editar(insumo)}>Editar insumo</Button></td>
      </tr>)}</tbody>
    </Table>
    <Paginacion pagina={pagina} cambiar={setPagina} {...consulta} />
  </>
}
