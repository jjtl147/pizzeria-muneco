import { Navigate, useLocation } from 'react-router-dom'

// Supabase puede devolver el enlace a Site URL si la URL específica no figura
// en su lista de redirecciones. Conservarlo y llevarlo al formulario correcto.
export default function RedireccionAuth({ children }) {
  const location = useLocation()
  const fragmento = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  const tipo = fragmento.get('type') || query.get('type')
  const esEnlace = fragmento.has('access_token') || query.has('token_hash')
  if (esEnlace && ['recovery', 'signup', 'email'].includes(tipo)) {
    const destino = tipo === 'recovery' ? '/restablecer' : '/auth/callback'
    if (location.pathname !== destino) return <Navigate replace to={`${destino}${location.search}${location.hash}`} />
  }
  return children
}
