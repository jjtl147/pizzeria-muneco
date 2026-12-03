import { Form } from 'react-bootstrap'
import { saboresDisponibles } from '../utils/especial'
import { dinero } from '../utils/formato'

export default function SelectorSabores({ producto, productos, seleccion, cambiar, prefijo }) {
  const opciones = saboresDisponibles(producto, productos)
  const cantidades = producto.especial.cantidades
  return <fieldset className="mb-3">
    <legend className="h6">Arma tu pizza</legend>
    <p className="small">Elige {cantidades.join(' o ')} sabores distintos en porciones iguales.</p>
    {opciones.map((p) => <Form.Check key={p.id} id={`${prefijo}-sabor-${p.id}`} type="checkbox"
      label={`${p.nombre}${producto.especial.regla_precio === 'FIJO' ? '' : ` — ${dinero(p.precio)}`}`}
      checked={seleccion.includes(p.id)} disabled={!seleccion.includes(p.id) && seleccion.length >= Math.max(...cantidades)}
      onChange={(e) => cambiar(e.target.checked ? [...seleccion, p.id] : seleccion.filter((id) => id !== p.id))} />)}
    <p className="small text-secondary mt-2 mb-0">{seleccion.length} seleccionados. {producto.especial.regla_precio === 'FIJO' ? 'Precio fijo por tamaño.'
      : producto.especial.regla_precio === 'MAYOR' ? 'Se cobra el sabor más caro.' : 'Se cobra el promedio de los sabores.'}</p>
  </fieldset>
}
