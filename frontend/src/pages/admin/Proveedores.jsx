import { useState } from 'react'
import { Alert, Badge, Button, Card, Col, Form, Row, Table } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'

const inicial = { nombre: '', telefono: '', email: '', direccion: '', activo: true }
export default function Proveedores() {
  const [pagina, setPagina] = useState(1)
  const consulta = useConsulta(`/api/proveedores?pagina=${pagina}`)
  const [seleccion, setSeleccion] = useState(null)
  const [form, setForm] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  function limpiar() { setSeleccion(null); setForm(inicial) }
  async function guardar(evento) {
    evento.preventDefault(); setOcupado(true); setError(''); setMensaje('')
    try {
      if (seleccion) await api.put(`/api/proveedores/${seleccion.id}`, { ...form, version: seleccion.version })
      else await api.post('/api/proveedores', form)
      limpiar(); consulta.recargar(); setMensaje('Proveedor guardado correctamente.')
    } catch (err) {
      setError(mensajeError(err))
      if (err.response?.status === 409) { limpiar(); consulta.recargar() }
    } finally { setOcupado(false) }
  }
  return <>
    <h2 className="h4">Gestionar proveedores</h2>
    <p className="text-secondary">Registra contactos y asigna un proveedor principal desde Insumos. Desactivar conserva las referencias existentes.</p>
    {error && <Alert variant="danger">{error}</Alert>}
    {mensaje && <Alert variant="success" role="status">{mensaje}</Alert>}
    <Card className="mb-4"><Card.Body><h3 className="h5">{seleccion ? 'Editar proveedor' : 'Nuevo proveedor'}</h3>
      <Form onSubmit={guardar}><fieldset disabled={ocupado}><Row className="g-3">
        {[['nombre', 'Nombre', 100, 'text'], ['telefono', 'Teléfono', 20, 'tel'], ['email', 'Correo', 150, 'email'], ['direccion', 'Dirección', 500, 'text']].map(([campo, label, limite, tipo]) =>
          <Form.Group as={Col} md={6} controlId={`proveedor-${campo}`} key={campo}><Form.Label>{label}</Form.Label>
            <Form.Control type={tipo} required={campo === 'nombre'} maxLength={limite} value={form[campo]} onChange={(e) => setForm({ ...form, [campo]: e.target.value })} />
          </Form.Group>)}
        <Col xs={12}><Form.Check id="proveedor-activo" label="Proveedor activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} /></Col>
        <Col className="d-flex gap-2"><Button type="submit">{ocupado ? 'Guardando...' : 'Guardar proveedor'}</Button><Button variant="outline-secondary" onClick={limpiar}>Cancelar edición</Button></Col>
      </Row></fieldset></Form>
    </Card.Body></Card>
    <EstadoConsulta {...consulta} />
    {!consulta.cargando && !consulta.error && consulta.data.length === 0 && <Alert variant="info">Todavía no hay proveedores registrados.</Alert>}
    <Table responsive striped><thead><tr><th>Nombre</th><th>Teléfono</th><th>Correo</th><th>Dirección</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{consulta.data.map((p) => <tr key={p.id}><td>{p.nombre}</td><td>{p.telefono}</td><td>{p.email}</td><td>{p.direccion}</td><td><Badge bg={p.activo ? 'success' : 'secondary'}>{p.activo ? 'Activo' : 'Inactivo'}</Badge></td>
        <td><Button size="sm" disabled={ocupado} onClick={() => { setSeleccion(p); setForm({ nombre: p.nombre, telefono: p.telefono, email: p.email, direccion: p.direccion, activo: p.activo }); setError(''); setMensaje('') }}>Editar proveedor</Button></td></tr>)}</tbody>
    </Table><Paginacion pagina={pagina} cambiar={setPagina} {...consulta} />
  </>
}
