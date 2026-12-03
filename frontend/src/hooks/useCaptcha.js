import { useState } from 'react'

export function useCaptcha() {
  const [token, setToken] = useState('')
  const [listo, setListo] = useState(false)
  const [intento, setIntento] = useState(0)
  return { token, listo, setToken, setListo, intento,
    reiniciar: () => { setToken(''); setListo(false); setIntento((n) => n + 1) } }
}
