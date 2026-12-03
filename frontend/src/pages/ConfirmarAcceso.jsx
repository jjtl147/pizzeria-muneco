import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Card, Form } from 'react-bootstrap'
import { useAuth } from '../context/AuthContext'
import api, { mensajeError } from '../services/api'

// Los tokens de sesión llegan en el fragmento. Las plantillas con token_hash
// intercambian el hash de un solo uso en Flask; la URL se limpia al entrar.
export default function ConfirmarAcceso({ recuperacion = false }) {
  const { usuario, aceptarSesion, cerrarSesion } = useAuth()
  const navigate = useNavigate()
  const [enlace] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const query = new URLSearchParams(window.location.search)
    return { token: params.get('access_token'), refresh_token: params.get('refresh_token'),
      expires_at: Math.floor(Date.now() / 1000) + Number(params.get('expires_in') || 3600),
      token_hash: query.get('token_hash'), tipo: params.get('type') || query.get('type'),
      error: params.has('error') || params.has('error_code') || query.has('error') || query.has('error_code') }
  })
  const comprobacion = useRef(null)
  const [sesionEnlace, setSesionEnlace] = useState(null)
  const [listo, setListo] = useState(false)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname)
    let vigente = true
    if (enlace.error || (!enlace.token_hash && (!enlace.token || !enlace.refresh_token)) || (recuperacion && enlace.tipo !== 'recovery')) {
      // No usar una sesión antigua para sustituir un enlace inválido.
      return () => { vigente = false }
    }
    // Reutilizar la promesa evita consumir dos veces el enlace en StrictMode.
    if (!comprobacion.current) comprobacion.current = (async () => {
      const sesion = enlace.token_hash
        ? (await api.post('/api/auth/verificar-enlace', { token_hash: enlace.token_hash, tipo: enlace.tipo })).data
        : enlace
      const cuenta = await aceptarSesion(sesion)
      return { ...sesion, usuarioId: cuenta.id }
    })()
    comprobacion.current.then((sesion) => { if (vigente) { setSesionEnlace(sesion); setListo(true) } })
      .catch(() => { if (vigente) setError('El enlace venció o no es válido. Solicita uno nuevo.') })
    return () => { vigente = false }
    // Procesar únicamente el enlace recibido al entrar a esta página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enlace, recuperacion])
  async function guardar(e) {
    e.preventDefault(); setError('')
    if (password !== confirmacion) { setError('Las contraseñas no coinciden.'); return }
    if (usuario?.id !== sesionEnlace?.usuarioId) { setError('La sesión cambió. Abre nuevamente el enlace de recuperación.'); return }
    setOcupado(true)
    try {
      const { data } = await api.put('/api/auth/password', { password })
      cerrarSesion()
      navigate('/login', { replace: true, state: { mensaje: data.mensaje } })
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  const invalido = enlace.error || (!enlace.token_hash && (!enlace.token || !enlace.refresh_token)) || (recuperacion && enlace.tipo !== 'recovery')
  return <Card className="auth-card mx-auto my-4" style={{ maxWidth: 500 }}><Card.Body>
    <h1 className="h3">{recuperacion ? 'Nueva contraseña' : 'Confirmar correo'}</h1>
    {(error || invalido) && <Alert variant="danger">{error || 'El enlace no es válido. Solicita uno nuevo.'}</Alert>}
    {!error && !invalido && !listo && <p>Comprobando enlace...</p>}
    {listo && !recuperacion && <><Alert variant="success">Correo confirmado. Ya puedes usar tu cuenta.</Alert><Link to="/catalogo">Ir al catálogo</Link></>}
    {listo && recuperacion && <Form onSubmit={guardar}>
      <Form.Group controlId="nueva-password" className="mb-3"><Form.Label>Nueva contraseña</Form.Label>
        <Form.Control type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Form.Group>
      <Form.Group controlId="confirmar-password" className="mb-3"><Form.Label>Repetir contraseña</Form.Label>
        <Form.Control type="password" required minLength={8} maxLength={256} autoComplete="new-password" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} /></Form.Group>
      <Button type="submit" disabled={ocupado}>{ocupado ? 'Guardando...' : 'Guardar contraseña'}</Button>
    </Form>}
    {(error || invalido) && <Link to="/recuperar">Solicitar otro enlace</Link>}
  </Card.Body></Card>
}
