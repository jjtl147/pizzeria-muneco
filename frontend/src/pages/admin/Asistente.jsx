import { useState } from 'react'
import { Alert, Badge, Button, Card, Form } from 'react-bootstrap'
import { useAuth } from '../../context/AuthContext'
import api, { mensajeError } from '../../services/api'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'

export default function Asistente() {
  const { usuario } = useAuth()
  const configuracion = useConsulta('/api/integraciones')
  const [mensajes, setMensajes] = useState([])
  const [pregunta, setPregunta] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function enviar(e) {
    e.preventDefault(); setError(''); setOcupado(true)
    const historial = [...mensajes.slice(-8), { role: 'user', content: pregunta }]
    try {
      const { data } = await api.post('/api/asistente', { mensajes: historial }, { timeout: 120000 })
      setMensajes([...historial, { role: 'assistant', content: data.respuesta }]); setPregunta('')
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  const disponible = Boolean(configuracion.data.asistente && !configuracion.cargando && !configuracion.error)
  return <><h2 className="h4">Asistente del negocio</h2><EstadoConsulta {...configuracion} />
    {!configuracion.cargando && !configuracion.error && <>
      <div className="d-flex gap-3 flex-wrap mb-3">
        <span>GroqCloud: <Badge bg={disponible ? 'success' : 'secondary'}>{disponible ? 'Configurado' : 'Sin configurar'}</Badge></span>
        <span>Avisos Telegram: <Badge bg={configuracion.data.telegram ? 'success' : 'secondary'}>{configuracion.data.telegram ? 'Configurados' : 'Sin configurar'}</Badge></span>
        <span>Consultas Telegram: <Badge bg={configuracion.data.consultas_telegram ? 'success' : 'secondary'}>{configuracion.data.consultas_telegram ? 'Configuradas' : 'Sin configurar'}</Badge></span>
      </div>
      {!configuracion.data.asistente && <Alert variant="info">El asistente todavía no está disponible. El administrador debe configurar el servicio.</Alert>}
      {!configuracion.data.consultas_telegram && <p className="text-secondary">Para vincular tu cuenta al bot, tu ID de administrador es <strong>{usuario?.id}</strong>. La recepción de consultas requiere activar el receptor de Telegram.</p>}
    </>}
    <p>Consulta ventas por fechas, stock de productos e insumos y consumo semanal. El asistente solo consulta información.</p>
    <div className="d-flex gap-2 flex-wrap mb-3" aria-label="Ejemplos de consultas">
      {['¿Cuánto vendimos hoy?', '¿Qué insumos tienen stock bajo?', '¿Cuál fue el consumo de insumos esta semana?'].map((ejemplo) =>
        <Button key={ejemplo} size="sm" variant="outline-primary" disabled={ocupado || !disponible} onClick={() => setPregunta(ejemplo)}>{ejemplo}</Button>)}
    </div>
    {error && <Alert variant="danger">{error}</Alert>}
    <div aria-live="polite">{mensajes.map((m, i) => <Card key={i} className="mb-2" body><strong>{m.role === 'user' ? 'Tú' : 'Asistente'}</strong><p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p></Card>)}</div>
    <Form onSubmit={enviar}><Form.Group className="mb-3" controlId="asistente-pregunta"><Form.Label>Tu consulta</Form.Label>
      <Form.Control as="textarea" rows={3} required maxLength={2000} value={pregunta} onChange={(e) => setPregunta(e.target.value)} disabled={ocupado || !disponible} />
    </Form.Group><Button type="submit" disabled={ocupado || !disponible}>{ocupado ? 'Consultando...' : 'Enviar consulta'}</Button>
      <Button variant="outline-secondary" className="ms-2" disabled={ocupado} onClick={() => { setMensajes([]); setPregunta(''); setError('') }}>Nueva conversación</Button>
    </Form>
  </>
}
