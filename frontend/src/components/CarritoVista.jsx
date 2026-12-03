import Table from 'react-bootstrap/Table'
import Button from 'react-bootstrap/Button'
import { Link } from 'react-router-dom'
import { nombreProducto } from '../utils/formato'
import { claveItem } from '../utils/especial'

/**
 * Componente visual para la vista del carrito de compras.
 * Recibe el estado y funciones de manipulación del carrito vía props.
 * 
 * Props:
 * - items: Array de productos en el carrito ({ id, nombre, precio, cantidad })
 * - eliminarDelCarrito: Función para remover un producto por su id
 * - cambiarCantidad: Función para actualizar la cantidad (id, nuevaCantidad)
 * - totalPrecio: Monto total acumulado del carrito (number)
 */
function CarritoVista({ items = [], eliminarDelCarrito, cambiarCantidad, totalPrecio = 0 }) {
  // Estado cuando el carrito no contiene productos
  if (!items || items.length === 0) {
    return (
      <div className="empty-cart">
        <span className="empty-cart-mark" aria-hidden="true">✳</span>
        <p className="section-kicker">Todavía hay lugar para algo rico</p>
        <h1>Tu carrito está vacío</h1>
        <p className="text-secondary">Un buen plan empieza eligiendo tu favorita.</p>
        <Button as={Link} to="/catalogo">Explorar el menú <span aria-hidden="true">↗</span></Button>
      </div>
    )
  }

  // Vista con la tabla de productos y el resumen de compra
  return (
    <div className="py-4">
      <p className="section-kicker">Ya casi está el plan</p>
      <h1 className="mb-2">Tu carrito</h1>
      <p className="text-secondary mb-4">Revisa tu selección antes de confirmar el pedido.</p>

      <Table striped bordered hover responsive className="align-middle">
        <thead className="table-light text-center">
          <tr>
            <th className="text-start">Producto</th>
            <th>Precio</th>
            <th>Cantidad</th>
            <th>Subtotal</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={claveItem(item)} className="text-center">
              <td className="text-start fw-semibold">{nombreProducto(item)}</td>
              <td>${Number(item.precio).toFixed(2)}</td>
              <td>
                <div className="d-flex justify-content-center align-items-center gap-2">
                  <Button
                    variant="outline-secondary"
                    size="sm"
                    aria-label={`Quitar una unidad de ${nombreProducto(item)}`}
                    onClick={() => cambiarCantidad(claveItem(item), item.cantidad - 1)}
                  >
                    -
                  </Button>
                  <span className="fw-bold px-2">{item.cantidad}</span>
                  <Button
                    variant="outline-secondary"
                    size="sm"
                    aria-label={`Añadir una unidad de ${nombreProducto(item)}`}
                    onClick={() => cambiarCantidad(claveItem(item), item.cantidad + 1)}
                  >
                    +
                  </Button>
                </div>
              </td>
              <td className="fw-semibold">
                ${(item.precio * item.cantidad).toFixed(2)}
              </td>
              <td>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => eliminarDelCarrito(claveItem(item))}
                >
                  Eliminar
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      <div className="cart-total d-flex justify-content-end align-items-center mt-4 p-4">
        <h4 className="fw-bold mb-0 text-dark">
          Total: <span className="text-primary">${Number(totalPrecio).toFixed(2)}</span>
        </h4>
      </div>
    </div>
  )
}

export default CarritoVista
