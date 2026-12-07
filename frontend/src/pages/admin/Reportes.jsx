import { useState } from 'react'
import { Alert, Button, Card, Col, Form, Row, Table } from 'react-bootstrap'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import GraficoBarras from '../../components/GraficoBarras'
import PanelDecisiones from '../../components/PanelDecisiones'
import OrdenReporte from '../../components/OrdenReporte'
import { dinero, nombreProducto } from '../../utils/formato'

function ordenarFilas(filas, campo, direccion) {
  const signo = direccion === 'asc' ? 1 : -1
  return [...filas].sort((a, b) => {
    const primero = a[campo]
    const segundo = b[campo]
    const diferencia = ['cantidad', 'total'].includes(campo)
      ? Number(primero) - Number(segundo)
      : String(primero ?? '').localeCompare(String(segundo ?? ''), 'es', { numeric: true })
    return signo * diferencia || nombreProducto(a).localeCompare(nombreProducto(b), 'es')
  })
}

export default function Reportes() {
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [rango, setRango] = useState(null)
  const [ordenDia, setOrdenDia] = useState({ campo: 'fecha', direccion: 'asc' })
  const [ordenPago, setOrdenPago] = useState({ campo: 'cantidad', direccion: 'desc' })
  const [ordenProducto, setOrdenProducto] = useState({ campo: 'cantidad', direccion: 'desc' })
  const [ordenConsumo, setOrdenConsumo] = useState({ campo: 'cantidad', direccion: 'desc' })
  const consulta = useConsulta(rango ? `/api/reportes/ventas?${new URLSearchParams(rango)}` : null)
  const reporte = !Array.isArray(consulta.data) ? consulta.data : null
  function consultar(e) {
    e.preventDefault()
    if (rango?.desde === desde && rango?.hasta === hasta) consulta.recargar()
    setRango({ desde, hasta })
  }
  function exportar() {
    const filas = [['Producto', 'Tamaño', 'Cantidad', 'Importe antes de descuentos'], ...reporte.por_producto.map((p) => [p.nombre, p.tamano || '', p.cantidad, p.total])]
    // Evitar que un nombre de producto sea interpretado como fórmula en Excel.
    const celda = (valor) => `"${String(valor ?? '').replace(/^[=+@-]/, "'").replaceAll('"', '""')}"`
    const csv = '\uFEFF' + filas.map((f) => f.map(celda).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a'); link.href = url; link.download = 'ventas-productos.csv'; link.click(); URL.revokeObjectURL(url)
  }
  return <><h2 className="h4">Ventas y estadísticas</h2><p>Selecciona un periodo para consultar. Las fechas se interpretan en horario de Bolivia.</p>
    <Form onSubmit={consultar} className="d-flex gap-3 flex-wrap mb-3">
      <Form.Group controlId="reporte-desde"><Form.Label>Desde</Form.Label><Form.Control type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} /></Form.Group>
      <Form.Group controlId="reporte-hasta"><Form.Label>Hasta</Form.Label><Form.Control type="date" required min={desde || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} /></Form.Group>
      <Button type="submit" className="align-self-end" disabled={consulta.cargando}>Consultar</Button>
      <Button variant="outline-secondary" className="align-self-end" onClick={() => { setDesde(''); setHasta(''); setRango(null) }}>Limpiar fechas</Button>
    </Form>
    {!rango && <Alert variant="info">Selecciona Desde y Hasta y pulsa Consultar para ver el reporte.</Alert>}
    <EstadoConsulta {...consulta} />
    {rango && reporte && !consulta.cargando && !consulta.error && <>
      <Row className="g-3 mb-4"><Col md={4}><Card body><h3 className="h6">Ventas cobradas</h3><strong className="fs-3">{dinero(reporte.total)}</strong></Card></Col>
        <Col md={4}><Card body><h3 className="h6">Cantidad de ventas</h3><strong className="fs-3">{reporte.cantidad}</strong></Card></Col>
        <Col md={4}><Card body><h3 className="h6">Promedio por venta</h3><strong className="fs-3">{dinero(reporte.cantidad ? reporte.total / reporte.cantidad : 0)}</strong></Card></Col></Row>
      <Row className="g-3 mb-4">
        <Col lg={6}><GraficoBarras titulo="Ingresos por día" descripcion="Total cobrado en cada día con ventas del periodo seleccionado."
          datos={[...reporte.por_dia].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((d) => ({ clave: d.fecha, etiqueta: d.fecha, valor: Number(d.total) }))}
          formatear={dinero} /></Col>
        <Col lg={6}><GraficoBarras titulo="Los 5 productos más vendidos" descripcion="Unidades vendidas y cobradas, separadas por tamaño."
          datos={[...reporte.por_producto].sort((a, b) => Number(b.cantidad) - Number(a.cantidad) || nombreProducto(a).localeCompare(nombreProducto(b))).slice(0, 5)
            .map((p, i) => ({ clave: i, etiqueta: nombreProducto(p), valor: Number(p.cantidad) }))}
          formatear={(valor) => `${valor.toLocaleString('es-BO')} ${valor === 1 ? 'unidad' : 'unidades'}`} /></Col>
      </Row>
      <h3 className="h5">Ventas por día</h3>
      <OrdenReporte titulo="ventas por día" opciones={[["fecha", "Fecha"], ["total", "Total cobrado"], ["cantidad", "Número de ventas"]]}
        {...ordenDia} cambiar={(campo, direccion) => setOrdenDia({ campo, direccion })} />
      <Table responsive striped><thead><tr><th>Fecha</th><th>Ventas</th><th>Total</th></tr></thead><tbody>
        {ordenarFilas(reporte.por_dia, ordenDia.campo, ordenDia.direccion).map((d) => <tr key={d.fecha}><td>{d.fecha}</td><td>{d.cantidad}</td><td>{dinero(d.total)}</td></tr>)}
      </tbody></Table><h3 className="h5">Métodos de pago</h3>
      <OrdenReporte titulo="métodos de pago" opciones={[["cantidad", "Número de ventas"], ["total", "Total cobrado"], ["metodo_pago", "Método"]]}
        {...ordenPago} cambiar={(campo, direccion) => setOrdenPago({ campo, direccion })} />
      <Table responsive striped><thead><tr><th>Pago</th><th>Ventas</th><th>Total</th></tr></thead><tbody>
        {ordenarFilas(reporte.por_pago, ordenPago.campo, ordenPago.direccion).map((p) => <tr key={p.metodo_pago}><td>{p.metodo_pago}</td><td>{p.cantidad}</td><td>{dinero(p.total)}</td></tr>)}
      </tbody></Table><div className="d-flex gap-3 align-items-center"><h3 className="h5">Ventas por producto y tamaño</h3><Button size="sm" variant="outline-primary" onClick={exportar}>Descargar CSV</Button></div>
      <p className="text-secondary">El detalle por producto muestra los importes antes de descuentos. Las ventas cobradas y los ingresos por día ya incluyen los descuentos aplicados.</p>
      <OrdenReporte titulo="ventas por producto" opciones={[["cantidad", "Unidades"], ["total", "Importe"], ["nombre", "Producto"]]}
        {...ordenProducto} cambiar={(campo, direccion) => setOrdenProducto({ campo, direccion })} />
      <Table responsive striped><thead><tr><th>Producto</th><th>Tamaño</th><th>Unidades</th><th>Importe antes de descuentos</th></tr></thead><tbody>
        {ordenarFilas(reporte.por_producto, ordenProducto.campo, ordenProducto.direccion).map((p, i) => <tr key={i}><td>{p.nombre}</td><td>{p.tamano || 'Único'}</td><td>{p.cantidad}</td><td>{dinero(p.total)}</td></tr>)}
      </tbody></Table><h3 className="h5">Consumo de productos en el periodo</h3>
      <Alert variant="info">Unidades reservadas o vendidas por pedidos no cancelados. No representa consumo de ingredientes.</Alert>
      <OrdenReporte titulo="consumo de productos" opciones={[["cantidad", "Unidades"], ["nombre", "Producto"]]}
        {...ordenConsumo} cambiar={(campo, direccion) => setOrdenConsumo({ campo, direccion })} />
      <Table responsive striped><thead><tr><th>Producto</th><th>Tamaño</th><th>Unidades</th></tr></thead><tbody>
        {ordenarFilas(reporte.consumo, ordenConsumo.campo, ordenConsumo.direccion).map((p, i) => <tr key={i}><td>{p.nombre}</td><td>{p.tamano || 'Único'}</td><td>{p.cantidad}</td></tr>)}
      </tbody></Table>
    </>}
    <PanelDecisiones key={rango ? `${rango.desde}:${rango.hasta}` : 'sin-rango'}
      reporte={rango && !consulta.cargando && !consulta.error ? reporte : null} rango={rango} />
  </>
}
