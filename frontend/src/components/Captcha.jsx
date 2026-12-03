import { useEffect, useRef, useState } from 'react'
import { Alert, Button } from 'react-bootstrap'
import api, { mensajeError } from '../services/api'

const scripts = new Map()
function cargar(proveedor) {
  if (!scripts.has(proveedor)) {
    const promesa = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = proveedor === 'turnstile'
        ? 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        : 'https://js.hcaptcha.com/1/api.js?render=explicit'
      script.async = true
      script.onload = resolve
      script.onerror = () => { script.remove(); reject(new Error('No se pudo cargar la verificación de seguridad.')) }
      document.head.appendChild(script)
    }).catch((error) => { scripts.delete(proveedor); throw error })
    scripts.set(proveedor, promesa)
  }
  return scripts.get(proveedor)
}

export default function Captcha({ setToken, setListo, intento }) {
  const contenedor = useRef(null)
  const [error, setError] = useState('')
  const [reintento, setReintento] = useState(0)
  useEffect(() => {
    let vigente = true, widget, proveedor
    setToken(''); setListo(false)
    async function iniciar() {
      try {
        const { data } = await api.get('/api/auth/config')
        if (!vigente) return
        if (!data.captcha.habilitado) { setListo(true); return }
        await cargar(data.captcha.proveedor)
        if (!vigente) return
        proveedor = data.captcha.proveedor === 'turnstile' ? window.turnstile : window.hcaptcha
        widget = proveedor.render(contenedor.current, {
          sitekey: data.captcha.site_key, language: 'es', theme: 'light',
          callback: (token) => { if (vigente) { setToken(token); setListo(true); setError('') } },
          'expired-callback': () => { if (vigente) { setToken(''); setListo(false) } },
          'error-callback': () => { if (vigente) { setToken(''); setListo(false); setError('No se pudo completar la verificación de seguridad.') } },
        })
      } catch (err) { if (vigente) setError(mensajeError(err)) }
    }
    iniciar()
    return () => { vigente = false; if (widget !== undefined) proveedor?.remove(widget) }
  }, [setToken, setListo, intento, reintento])
  return <div className="mb-3">
    <div ref={contenedor} />
    {error && <Alert variant="warning">{error} <Button size="sm" variant="outline-dark"
      onClick={() => { setError(''); setReintento((n) => n + 1) }}>Reintentar verificación</Button></Alert>}
  </div>
}
