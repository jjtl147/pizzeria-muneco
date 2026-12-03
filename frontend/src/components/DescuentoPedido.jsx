import { dinero } from '../utils/formato'

export default function DescuentoPedido({ pedido }) {
  if (!pedido.cupon_codigo) return null
  return <p>Subtotal: {dinero(Number(pedido.total) + Number(pedido.descuento))}<br />
    Cupón {pedido.cupon_codigo} ({pedido.cupon_porcentaje} %): −{dinero(pedido.descuento)}</p>
}
