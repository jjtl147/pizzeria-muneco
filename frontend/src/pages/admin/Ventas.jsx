import { useState } from 'react'
import { Alert, Button, Form, Table, Card } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import Paginacion from '../../components/Paginacion'
import NotaVenta from '../../components/NotaVenta'
import SelectorSabores from '../../components/SelectorSabores'
import { claveItem, itemPedido, prepararEspecial } from '../../utils/especial'
import { dinero, fecha, nombreProducto } from '../../utils/formato'
export default function Ventas() {
  const [nota, setNota] = useState(null)
  const [ultimaVenta, setUltimaVenta] = useState(null)
  const [generandoNota, setGenerandoNota] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [rango, setRango] = useState(null)
  const consulta = useConsulta(rango ? `/api/ventas?${new URLSearchParams({ ...rango, pagina })}` : null)
  const catalogo = useConsulta('/api/productos')
  const [sabores, setSabores] = useState([])
  const [productoId, setProductoId] = useState('')
  const [cantidad, setCantidad] = useState(1)
  const [items, setItems] = useState([])
  const [pago, setPago] = useState('EFECTIVO')
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [ocupado, setOcupado] = useState(false)
  function consultar(e) {
    e.preventDefault()
    if (rango?.desde === desde && rango?.hasta === hasta && pagina === 1) consulta.recargar()
    setRango({ desde, hasta }); setPagina(1)
  }
  const seleccionado = catalogo.data.find((p) => p.id === Number(productoId))
  function agregar(e) {
    e.preventDefault()
    const producto = seleccionado?.especial ? prepararEspecial(seleccionado, sabores, catalogo.data) : seleccionado
    if (!producto || !Number.isInteger(Number(cantidad)) || Number(cantidad) < 1) return
    setItems((actuales) => actuales.some((p) => claveItem(p) === claveItem(producto)) ? actuales.map((p) => claveItem(p) === claveItem(producto) ? { ...p, cantidad: p.cantidad + Number(cantidad) } : p) : [...actuales, { ...producto, cantidad: Number(cantidad) }])
  }
  async function vender() {
    if (!window.confirm('¿Confirmar esta venta y su pago recibido?')) return
    setOcupado(true); setError(''); setMensaje('')
    try {
      const { data } = await api.post('/api/ventas', { metodo_pago: pago, items: items.map(itemPedido) })
      setUltimaVenta(data.data.venta.id); setItems([]); setMensaje(`Venta registrada para el pedido #${data.data.pedido_id}.`); consulta.recargar(); catalogo.recargar()
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  async function generarNota(id) {
    setGenerandoNota(true); setError('')
    try {
      const { data } = await api.post(`/api/ventas/${id}/nota`)
      setNota(data.data)
    } catch (err) { setError(mensajeError(err)) } finally { setGenerandoNota(false) }
  }
  return <><NotaVenta nota={nota} cerrar={() => setNota(null)} /><h2 className="h4">Ventas</h2>{error && <Alert variant="danger">{error}</Alert>}{mensaje && <Alert variant="success">{mensaje}</Alert>}
    {ultimaVenta && <Button className="mb-3" disabled={generandoNota} onClick={() => generarNota(ultimaVenta)}>Generar nota de la última venta</Button>}
    <Card className="mb-4"><Card.Body><h3 className="h5">Registrar venta en local</h3><EstadoConsulta {...catalogo} />
      <Form onSubmit={agregar} className="mb-3"><fieldset className="d-flex gap-2 flex-wrap" disabled={ocupado || catalogo.cargando}>
        <Form.Select aria-label="Producto y tamaño" required value={productoId} onChange={(e) => { setProductoId(e.target.value); setSabores([]) }}><option value="">Seleccionar producto</option>
          {catalogo.data.map((p) => <option key={p.id} value={p.id}>{nombreProducto(p)} — {p.especial && p.especial.regla_precio !== 'FIJO' ? 'Precio según sabores' : dinero(p.precio)}</option>)}</Form.Select>
        {seleccionado?.especial && <SelectorSabores producto={seleccionado} productos={catalogo.data} seleccion={sabores} cambiar={setSabores} prefijo="venta" />}
        <Form.Control aria-label="Cantidad" type="number" min="1" step="1" required value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
        <Button type="submit" disabled={Boolean(seleccionado?.especial && !prepararEspecial(seleccionado, sabores, catalogo.data))}>Agregar producto</Button>
      </fieldset></Form>
      <Table responsive><thead><tr><th>Producto</th><th>Cantidad</th><th>Subtotal</th><th>Acciones</th></tr></thead><tbody>
        {items.map((p) => <tr key={claveItem(p)}><td>{nombreProducto(p)}</td><td>{p.cantidad}</td><td>{dinero(p.cantidad * p.precio)}</td><td><Button size="sm" variant="outline-danger" disabled={ocupado} onClick={() => setItems(items.filter((i) => claveItem(i) !== claveItem(p)))}>Quitar</Button></td></tr>)}
      </tbody></Table><p>Total estimado: <strong>{dinero(items.reduce((t, p) => t + p.precio * p.cantidad, 0))}</strong></p>
      <Form.Group controlId="venta-pago" className="mb-3"><Form.Label>Pago recibido</Form.Label><Form.Select value={pago} disabled={ocupado} onChange={(e) => setPago(e.target.value)}>{['EFECTIVO', 'QR'].map((m) => <option key={m}>{m}</option>)}</Form.Select></Form.Group>
      <Button disabled={ocupado || !items.length} onClick={vender}>{ocupado ? 'Registrando...' : 'Confirmar venta'}</Button>
    </Card.Body></Card><h3 className="h5">Ventas registradas</h3>
    <Form onSubmit={consultar} className="d-flex gap-3 flex-wrap align-items-end mb-3">
      <Form.Group controlId="ventas-desde"><Form.Label>Desde</Form.Label>
        <Form.Control type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} /></Form.Group>
      <Form.Group controlId="ventas-hasta"><Form.Label>Hasta</Form.Label>
        <Form.Control type="date" required min={desde || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Form.Group>
      <Button type="submit" disabled={consulta.cargando}>Consultar ventas</Button>
      <Button variant="outline-secondary" onClick={() => { setDesde(''); setHasta(''); setRango(null); setPagina(1) }}>Limpiar fechas</Button>
    </Form>
    {!rango && <Alert variant="info">Selecciona Desde y Hasta y pulsa Consultar ventas para ver el historial.</Alert>}
    <EstadoConsulta {...consulta} />
    {rango && !consulta.cargando && !consulta.error && <><Table responsive striped><thead><tr><th>Venta</th><th>Pedido</th><th>Fecha</th><th>Vendedor</th><th>Pago</th><th>Total</th><th>Nota de venta</th></tr></thead><tbody>
      {consulta.data.map((v) => <tr key={v.id}><td>#{v.id}</td><td>#{v.pedido_id}</td><td>{fecha(v.fecha_venta)}</td><td>{v.usuarios?.nombre || '—'}</td><td>{v.metodo_pago}</td><td>{dinero(v.total)}</td><td><Button size="sm" disabled={generandoNota} onClick={() => generarNota(v.id)}>Generar nota de venta</Button></td></tr>)}
    </tbody></Table>
    {!consulta.data.length && <p>No hay ventas en el periodo seleccionado.</p>}
    <Paginacion pagina={pagina} cambiar={setPagina} {...consulta} /></>}
  </>
}
