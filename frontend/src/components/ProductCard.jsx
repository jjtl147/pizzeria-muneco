import { useContext, useState } from 'react'
import { Card, Button, Form } from 'react-bootstrap'
import { CartContext } from '../context/CartContext'
import { dinero } from '../utils/formato'
import ProductImage from './ProductImage'
import SelectorSabores from './SelectorSabores'
import { prepararEspecial } from '../utils/especial'

export default function ProductCard({ variantes, productos = [] }) {
  const { agregarAlCarrito } = useContext(CartContext)
  const [sabores, setSabores] = useState([])
  const [seleccion, setSeleccion] = useState(variantes[0].id)
  const producto = variantes.find((p) => p.id === seleccion) || variantes[0]
  const inventario = Array.isArray(producto.inventario) ? producto.inventario[0] : producto.inventario
  const disponible = Boolean(inventario && inventario.stock_actual > 0)
  const [agregado, setAgregado] = useState(false)
  const especial = producto.especial ? prepararEspecial(producto, sabores, productos) : null
  const valido = !producto.especial || Boolean(especial)
  function agregar() {
    if (!valido) return
    agregarAlCarrito({ id: producto.id, nombre: producto.nombre, tamano: producto.tamano,
      precio: Number(especial?.precio ?? producto.precio), imagen: producto.imagen, ...(especial ? { sabores: especial.sabores } : {}) })
    setAgregado(true)
  }
  return <Card className="product-card h-100">
    <ProductImage src={producto.imagen} nombre={producto.nombre} />
    <Card.Body className="d-flex flex-column"><div className="product-meta"><span className="product-eyebrow">Elige tu favorito</span><span className={`stock-label${disponible ? '' : ' stock-empty'}`}>{disponible ? 'Disponible' : 'Agotado'}</span></div><Card.Title as="h3">{producto.nombre}</Card.Title>
      <Card.Text className="flex-grow-1 text-secondary">{producto.descripcion}</Card.Text>
      {(variantes.length > 1 || producto.tamano) && <Form.Group className="mb-3" controlId={`tamano-${variantes[0].id}`}>
        <Form.Label>Tamaño</Form.Label><Form.Select value={producto.id} onChange={(e) => { setSeleccion(Number(e.target.value)); setSabores([]); setAgregado(false) }}>
          {variantes.map((p) => <option key={p.id} value={p.id}>{p.tamano || 'Único'} — {p.especial && p.especial.regla_precio !== 'FIJO' ? 'Precio según sabores' : dinero(p.precio)}</option>)}
        </Form.Select></Form.Group>}
      {producto.especial && <SelectorSabores producto={producto} productos={productos} seleccion={sabores}
        cambiar={(ids) => { setSabores(ids); setAgregado(false) }} prefijo={`catalogo-${producto.id}`} />}
      <strong className="product-price mb-3">{producto.especial && !especial && producto.especial.regla_precio !== 'FIJO' ? 'Elige los sabores para ver el precio' : dinero(especial?.precio ?? producto.precio)}</strong>
      <Button disabled={!disponible || !valido} onClick={agregar}>{disponible ? 'Agregar al carrito' : 'Sin stock'}</Button>
      {agregado && <small className="text-success mt-2" role="status">Producto agregado.</small>}
    </Card.Body>
  </Card>
}
