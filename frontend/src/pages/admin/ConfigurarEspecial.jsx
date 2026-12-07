import { useEffect, useState } from 'react'
import { Alert, Button, Card, Form } from 'react-bootstrap'
import api, { mensajeError } from '../../services/api'
import { nombreProducto } from '../../utils/formato'

export default function ConfigurarEspecial({ producto, cerrar, guardada }) {
  const [config, setConfig] = useState(producto.especial || { cantidades: [2], sabores: [], regla_precio: 'FIJO' })
  const [habilitada, setHabilitada] = useState(Boolean(producto.especial))
  const [productos, setProductos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    async function cargar() {
      try {
        const todos = []
        let pagina = 1, hayMas = true
        while (hayMas) {
          const { data } = await api.get(`/api/admin/productos?pagina=${pagina}`, { signal: controller.signal })
          todos.push(...data.data); hayMas = data.hay_mas; pagina += 1
        }
        if (!controller.signal.aborted) setProductos(todos)
      } catch (err) { if (!controller.signal.aborted) setError(mensajeError(err)) }
      finally { if (!controller.signal.aborted) setCargando(false) }
    }
    cargar()
    return () => controller.abort()
  }, [])
  const opciones = productos.filter((p) => p.id !== producto.id && p.activo && !p.especial
    && p.tamano?.trim().toLowerCase() === producto.tamano?.trim().toLowerCase())
  function marcar(campo, valor, marcado) {
    setConfig({ ...config, [campo]: marcado ? [...config[campo], valor].sort((a, b) => a - b) : config[campo].filter((i) => i !== valor) })
  }
  async function guardar(e) {
    e.preventDefault(); setOcupado(true); setError('')
    try {
      await api.put(`/api/productos/${producto.id}/especial`, { especial: habilitada ? config : null })
      guardada()
    } catch (err) { setError(mensajeError(err)) } finally { setOcupado(false) }
  }
  return <Card className="mb-4"><Card.Body>
    <h3 className="h5">Pizza configurable: {nombreProducto(producto)}</h3>
    <p>Cada tamaño conserva su precio y stock. Selecciona las pizzas que podrán combinarse; al hacer un pedido se tomará automáticamente la mitad o un cuarto de la receta completa de cada sabor elegido. No necesitas crear una receta para esta pizza configurable.</p>
    {error && <Alert variant="danger">{error}</Alert>}
    {cargando && <p role="status">Cargando sabores...</p>}
    <Form onSubmit={guardar}><fieldset disabled={ocupado || cargando}>
      <Form.Check id="especial-habilitada" label="Permitir que el cliente combine sabores" checked={habilitada} onChange={(e) => setHabilitada(e.target.checked)} />
      {habilitada && <>
        <p className="mt-3 mb-1">Cantidad de sabores por pizza</p>
        {[2, 4].map((n) => <Form.Check key={n} id={`especial-cantidad-${n}`} label={`${n} sabores, porciones de 1/${n}`} checked={config.cantidades.includes(n)} onChange={(e) => marcar('cantidades', n, e.target.checked)} />)}
        <Form.Group className="my-3" controlId="especial-precio"><Form.Label>Regla de precio</Form.Label>
          <Form.Select value={config.regla_precio} onChange={(e) => setConfig({ ...config, regla_precio: e.target.value })}>
            <option value="FIJO">Precio fijo del producto para este tamaño</option><option value="PROMEDIO">Promedio de los sabores elegidos</option><option value="MAYOR">Precio del sabor más caro</option>
          </Form.Select></Form.Group>
        <p className="mb-1">Sabores habilitados del mismo tamaño</p>
        {opciones.map((p) => <Form.Check key={p.id} id={`especial-opcion-${p.id}`} label={`${p.nombre} · #${p.id}`} checked={config.sabores.includes(p.id)} onChange={(e) => marcar('sabores', p.id, e.target.checked)} />)}
        {!opciones.length && <Alert variant="info">Registra primero al menos dos sabores con este mismo tamaño.</Alert>}
        {config.sabores.some((id) => !opciones.some((p) => p.id === id)) && <Alert variant="warning" className="mt-2">Hay sabores que ya no están disponibles en este tamaño. <Button variant="link" onClick={() => setConfig({ ...config, sabores: config.sabores.filter((id) => opciones.some((p) => p.id === id)) })}>Quitar sabores no disponibles</Button></Alert>}
      </>}
      <div className="d-flex gap-2 mt-3"><Button type="submit">{ocupado ? 'Guardando...' : 'Guardar configuración'}</Button><Button variant="outline-secondary" onClick={cerrar}>Cerrar configuración</Button></div>
    </fieldset></Form>
  </Card.Body></Card>
}
