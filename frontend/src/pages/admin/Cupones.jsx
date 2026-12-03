import { useState } from 'react'
import { Alert, Badge, Button, Card, Form, Table } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'

const inicial = { codigo_cupon: '', porcentaje: 10, activo: true }
export default function Cupones() {
  const [pagina, setPagina] = useState(1)
  const consulta = useConsulta(`/api/cupones?pagina=${pagina}`)
  const [seleccion, setSeleccion] = useState(null)
  const [form, setForm] = useState(inicial)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  function limpiar() { setSeleccion(null); setForm(inicial) }
  async function guardar(e) {
    e.preventDefault(); setOcupado(true); setError(''); setMensaje('')
    try {
      const datos = { ...form, porcentaje: Number(form.porcentaje) }
      if (seleccion) await api.put(`/api/cupones/${seleccion.id}`, { ...datos, version: seleccion.version })
      else await api.post('/api/cupones', datos)
      limpiar(); consulta.recargar(); setMensaje('Cupón guardado correctamente.')
    } catch (err) {
      setError(mensajeError(err))
      if (err.response?.status === 409) consulta.recargar()
    } finally { setOcupado(false) }
  }
  return <>
    <h2 className="h4">Gestionar cupones</h2>
    <p>Comparte el código con tus clientes. Se aplica un cupón por pedido web y puede reutilizarse mientras esté activo. Desactívalo cuando termine la promoción.</p>
    {error && <Alert variant="danger">{error}</Alert>}
    {mensaje && <Alert variant="success" role="status">{mensaje}</Alert>}
    <Card className="mb-4"><Card.Body><h3 className="h5">{seleccion ? 'Editar cupón' : 'Nuevo cupón'}</h3>
      <Form onSubmit={guardar}><fieldset disabled={ocupado}>
        <Form.Group className="mb-3" controlId="cupon-codigo"><Form.Label>Código</Form.Label>
          <Form.Control required minLength={3} maxLength={24} pattern="[A-Za-z0-9\-]{3,24}" readOnly={Boolean(seleccion)} value={form.codigo_cupon}
            onChange={(e) => setForm({ ...form, codigo_cupon: e.target.value.toUpperCase() })} />
          <Form.Text>De 3 a 24 letras, números o guiones. El código se conserva después de crearlo.</Form.Text>
          {!seleccion && <div><Button className="mt-2" variant="outline-secondary" size="sm" onClick={() => setForm({ ...form, codigo_cupon: `MUNECO-${crypto.randomUUID().slice(0, 8).toUpperCase()}` })}>Generar código</Button></div>}
        </Form.Group>
        <Form.Group className="mb-3" controlId="cupon-porcentaje"><Form.Label>Descuento (%)</Form.Label>
          <Form.Control type="number" required min={1} max={99} step={1} value={form.porcentaje} onChange={(e) => setForm({ ...form, porcentaje: e.target.value })} />
        </Form.Group>
        <Form.Check className="mb-3" id="cupon-activo" label="Cupón activo" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
        <div className="d-flex gap-2"><Button type="submit">{ocupado ? 'Guardando...' : 'Guardar cupón'}</Button>{seleccion && <Button variant="outline-secondary" onClick={limpiar}>Cancelar edición</Button>}</div>
      </fieldset></Form>
    </Card.Body></Card>
    <EstadoConsulta {...consulta} />
    {!consulta.cargando && !consulta.error && consulta.data.length === 0 && <Alert variant="info">Todavía no hay cupones registrados.</Alert>}
    <Table responsive striped><thead><tr><th>Código</th><th>Descuento</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{consulta.data.map((c) => <tr key={c.id}><td>{c.codigo}</td><td>{c.porcentaje} %</td><td><Badge bg={c.activo ? 'success' : 'secondary'}>{c.activo ? 'Activo' : 'Inactivo'}</Badge></td>
        <td><Button size="sm" disabled={ocupado} onClick={() => { setSeleccion(c); setForm({ codigo_cupon: c.codigo, porcentaje: c.porcentaje, activo: c.activo }); setError(''); setMensaje('') }}>Editar cupón</Button></td></tr>)}</tbody>
    </Table><Paginacion pagina={pagina} cambiar={setPagina} {...consulta} />
  </>
}
