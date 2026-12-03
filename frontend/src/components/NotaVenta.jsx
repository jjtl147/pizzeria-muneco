import DescuentoPedido from '../components/DescuentoPedido'
import { useRef, useState } from 'react'
import { Alert, Button, Modal, Table } from 'react-bootstrap'
import { dinero, fecha, nombreProducto } from '../utils/formato'

export default function NotaVenta({ nota, cerrar }) {
  const contenido = useRef(null)
  const [error, setError] = useState('')
  function imprimir() {
    setError('')
    const ventana = window.open('', '_blank', 'width=800,height=700')
    if (!ventana) { setError('Permite abrir la ventana de impresión para imprimir o guardar como PDF.'); return }
    const doc = ventana.document
    doc.title = nota.numero
    const estilo = doc.createElement('style')
    estilo.textContent = 'body{font:14px Arial,sans-serif;color:#111;padding:24px}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border-bottom:1px solid #ddd;text-align:left;padding:8px}h2{margin-bottom:4px}@page{margin:15mm}'
    doc.head.append(estilo)
    doc.body.append(doc.importNode(contenido.current, true))
    ventana.focus()
    ventana.print()
  }
  return <Modal show={Boolean(nota)} onHide={cerrar} size="lg" aria-labelledby="nota-titulo">
    <Modal.Header closeButton><Modal.Title id="nota-titulo">Nota de venta</Modal.Title></Modal.Header>
    <Modal.Body>{error && <Alert variant="warning">{error}</Alert>}{nota && <div ref={contenido}>
      <h2>Pizzería Muñeco</h2><h3>Nota de venta {nota.numero}</h3>
      <p>Emitida: {fecha(nota.emitida_en)}<br />Venta: #{nota.venta_id} · Pedido: #{nota.datos.pedido_id}<br />
        Fecha de venta: {fecha(nota.datos.fecha_venta)}<br />Atendido por: {nota.datos.vendedor}<br />Pago: {nota.datos.metodo_pago}</p>
      <Table responsive><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Subtotal</th></tr></thead>
        <tbody>{nota.datos.items.map((item, i) => <tr key={i}><td>{nombreProducto(item)}</td><td>{item.cantidad}</td><td>{dinero(item.precio_unitario)}</td><td>{dinero(item.subtotal)}</td></tr>)}</tbody>
      </Table><DescuentoPedido pedido={nota.datos} /><p><strong>Total: {dinero(nota.datos.total)}</strong></p>
    </div>}</Modal.Body>
    <Modal.Footer><Button variant="secondary" onClick={cerrar}>Cerrar</Button><Button onClick={imprimir}>Imprimir / Guardar PDF</Button></Modal.Footer>
  </Modal>
}
