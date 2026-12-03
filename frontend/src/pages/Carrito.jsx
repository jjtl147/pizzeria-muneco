import { useContext, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Form, Card } from 'react-bootstrap'
import { CartContext } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import CarritoVista from '../components/CarritoVista'
import { itemPedido } from '../utils/especial'
import api, { mensajeError } from '../services/api'
import { dinero } from '../utils/formato'

export default function Carrito() {
  const carrito = useContext(CartContext)
  const { usuario, tieneRol } = useAuth()
  const navigate = useNavigate()
  const [modalidad, setModalidad] = useState('PARA_LLEVAR')
  const [telefono, setTelefono] = useState(usuario?.telefono || '')
  const [pago, setPago] = useState('EFECTIVO')
  const [observaciones, setObservaciones] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [codigo, setCodigo] = useState('')
  const [cupon, setCupon] = useState(null)
  const [validando, setValidando] = useState(false)
  const descuento = cupon ? Math.round(carrito.totalPrecio * cupon.porcentaje) / 100 : 0
  async function aplicarCupon() {
    setError(''); setValidando(true); setCupon(null)
    try {
      const { data } = await api.post('/api/cupones/validar', { codigo_cupon: codigo })
      setCupon(data.data); setCodigo(data.data.codigo)
    } catch (err) { setError(mensajeError(err)) } finally { setValidando(false) }
  }
  async function confirmar(e) {
    e.preventDefault()
    if (validando || enviando || (codigo.trim() && !cupon)) return
    setError(''); setEnviando(true)
    try {
      const { data } = await api.post('/api/pedidos', {
        modalidad, telefono_contacto: telefono, metodo_pago: pago,
        observaciones,
        ...(cupon ? { codigo_cupon: cupon.codigo } : {}),
        items: carrito.items.map(itemPedido),
      })
      carrito.vaciarCarrito()
      navigate('/mis-pedidos', { state: { mensaje: `Pedido #${data.data.pedido.id} registrado correctamente.` } })
    } catch (err) { setError(mensajeError(err)) } finally { setEnviando(false) }
  }
  return <>
    <fieldset disabled={enviando || validando}><CarritoVista {...carrito} /></fieldset>
    {carrito.items.length > 0 && (!usuario ? <Alert variant="info"><Link to="/login" state={{ desde: '/carrito' }}>Inicia sesión</Link> para confirmar tu pedido.</Alert>
      : !tieneRol('CLIENTE') ? <Alert variant="warning">Necesitas el rol CLIENTE para realizar un pedido personal.</Alert>
      : <Card className="my-4"><Card.Body><h2 className="h4">Confirmar pedido</h2>
        {error && <Alert variant="danger">{error}</Alert>}
        <Form onSubmit={confirmar}><fieldset disabled={enviando || validando}>
          <Form.Group className="mb-3" controlId="pedido-modalidad"><Form.Label>¿Cómo recibirás tu pedido?</Form.Label>
            <Form.Select value={modalidad} onChange={(e) => setModalidad(e.target.value)}>
              <option value="PARA_LLEVAR">Para llevar</option>
              <option value="EN_LOCAL">Consumir en el local</option>
            </Form.Select></Form.Group>
          <Form.Group className="mb-3" controlId="entrega-telefono"><Form.Label>Teléfono de contacto</Form.Label>
            <Form.Control type="tel" maxLength={20} value={telefono} onChange={(e) => setTelefono(e.target.value)} /></Form.Group>
          <Form.Group className="mb-3" controlId="entrega-pago"><Form.Label>Método de pago</Form.Label>
            <Form.Select value={pago} onChange={(e) => setPago(e.target.value)}>{['EFECTIVO', 'QR'].map((m) => <option key={m}>{m}</option>)}</Form.Select>
            <Form.Text>El pago lo confirma el personal al entregar el pedido.</Form.Text></Form.Group>
          <Form.Group className="mb-3" controlId="pedido-observaciones"><Form.Label>Observaciones (opcional)</Form.Label>
            <Form.Control as="textarea" rows={3} maxLength={500} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
            <Form.Text>Indicaciones para preparar tu pedido. {observaciones.length}/500 caracteres.</Form.Text>
          </Form.Group>
          <Form.Group className="mb-3" controlId="pedido-cupon"><Form.Label>Cupón de descuento (opcional)</Form.Label>
            <Form.Control maxLength={24} value={codigo} onChange={(e) => { setCodigo(e.target.value.toUpperCase()); setCupon(null) }} />
            <div className="d-flex gap-2 mt-2"><Button type="button" variant="outline-primary" disabled={!codigo.trim()} onClick={aplicarCupon}>{validando ? 'Validando...' : 'Aplicar cupón'}</Button>
              {codigo && <Button type="button" variant="outline-secondary" onClick={() => { setCodigo(''); setCupon(null); setError('') }}>Quitar cupón</Button>}</div>
            {codigo.trim() && !cupon && <Form.Text>Aplica el código o quítalo antes de confirmar el pedido.</Form.Text>}
          </Form.Group>
          {cupon && <Alert variant="success" role="status">Cupón {cupon.codigo}: {cupon.porcentaje} % de descuento.<br />
            Descuento estimado: {dinero(descuento)}<br /><strong>Total estimado: {dinero(carrito.totalPrecio - descuento)}</strong><br />
            El precio y la vigencia del cupón se verifican al confirmar.</Alert>}
          <Button type="submit" disabled={Boolean(codigo.trim() && !cupon)}>{enviando ? 'Registrando...' : 'Confirmar pedido'}</Button>
        </fieldset></Form>
      </Card.Body></Card>)}
  </>
}
