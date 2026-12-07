import { useState } from 'react'
import { Alert, Button, Card, Col, Form, Row } from 'react-bootstrap'
import useConsulta from '../hooks/useConsulta'
import EstadoConsulta from './EstadoConsulta'
import GraficoBarras from './GraficoBarras'
import OrdenReporte from './OrdenReporte'
import { dinero, nombreProducto } from '../utils/formato'
import { diasInclusivos, fechasValidas, productosMenosVendidos, ventasPorMes,
  ventasPorSemana, variacionPorcentual } from '../utils/reportes'

const anioActual = Number(new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/La_Paz', year: 'numeric' }).format(new Date()))

function cambio(actual, previo) {
  const porcentaje = variacionPorcentual(actual, previo)
  return porcentaje === null ? 'Sin base de comparación'
    : `${porcentaje > 0 ? '+' : ''}${porcentaje.toFixed(1)} %`
}

export default function PanelDecisiones({ reporte, rango }) {
  const [comparar, setComparar] = useState(false)
  const [desdePrevio, setDesdePrevio] = useState('')
  const [hastaPrevio, setHastaPrevio] = useState('')
  const [periodoPrevio, setPeriodoPrevio] = useState(null)
  const [errorFechas, setErrorFechas] = useState('')
  const [anio, setAnio] = useState(String(anioActual))
  const [anioConsultado, setAnioConsultado] = useState(null)
  const [ordenAnual, setOrdenAnual] = useState({ campo: 'mes', direccion: 'asc' })
  const [ordenSemana, setOrdenSemana] = useState('original')
  const previa = useConsulta(periodoPrevio ? `/api/reportes/ventas?${new URLSearchParams(periodoPrevio)}` : null)
  const anual = useConsulta(anioConsultado ? `/api/reportes/ventas?${new URLSearchParams({
    desde: `${anioConsultado}-01-01`, hasta: `${anioConsultado}-12-31` })}` : null)
  const datosPrevios = !Array.isArray(previa.data) ? previa.data : null
  const datosAnuales = !Array.isArray(anual.data) ? anual.data : null

  function consultarComparacion(evento) {
    evento.preventDefault()
    if (!fechasValidas(desdePrevio, hastaPrevio)
        || diasInclusivos(rango.desde, rango.hasta) !== diasInclusivos(desdePrevio, hastaPrevio)) {
      setErrorFechas('Selecciona un período válido con la misma cantidad de días que el período principal.')
      return
    }
    setErrorFechas('')
    if (periodoPrevio?.desde === desdePrevio && periodoPrevio?.hasta === hastaPrevio) previa.recargar()
    setPeriodoPrevio({ desde: desdePrevio, hasta: hastaPrevio })
  }

  function consultarAnio(evento) {
    evento.preventDefault()
    const elegido = Number(anio)
    if (!Number.isInteger(elegido) || elegido < 2000 || elegido > anioActual) return
    if (anioConsultado === elegido) anual.recargar()
    setAnioConsultado(elegido)
  }

  const anterioresListos = Boolean(comparar && rango && periodoPrevio && reporte && datosPrevios
    && !previa.cargando && !previa.error)
  const promedio = (datos) => Number(datos.cantidad) ? Number(datos.total) / Number(datos.cantidad) : 0
  const mesesAnuales = anioConsultado && datosAnuales ? ventasPorMes(datosAnuales, anioConsultado) : []
  const mesesOrdenados = [...mesesAnuales].sort((a, b) => {
    const diferencia = ordenAnual.campo === 'mes' ? a.clave - b.clave : a.valor - b.valor
    return (ordenAnual.direccion === 'asc' ? 1 : -1) * diferencia || a.clave - b.clave
  })
  const semana = rango && reporte ? ventasPorSemana(reporte, rango.desde, rango.hasta) : []
  const semanaOrdenada = ordenSemana === 'original' ? semana : [...semana].sort((a, b) =>
    (ordenSemana === 'asc' ? 1 : -1) * (a.valor - b.valor) || a.clave - b.clave)

  return <>
    {rango && reporte && <>
      <Row className="g-3 mb-4">
        <Col lg={6}><GraficoBarras titulo="Los 5 productos menos vendidos"
          descripcion="Productos activos; incluye los que no tuvieron ventas cobradas en el período."
          datos={productosMenosVendidos(reporte).map((producto) => ({ clave: producto.id,
            etiqueta: nombreProducto(producto), valor: Number(producto.cantidad) }))}
          formatear={(valor) => `${valor.toLocaleString('es-BO')} ${valor === 1 ? 'unidad' : 'unidades'}`} /></Col>
        <Col lg={6}><GraficoBarras titulo="Ventas por método de pago"
          descripcion="Cantidad de ventas cobradas mediante cada método."
          datos={[...reporte.por_pago].sort((a, b) => Number(b.cantidad) - Number(a.cantidad))
            .map((pago) => ({ clave: pago.metodo_pago, etiqueta: pago.metodo_pago, valor: Number(pago.cantidad) }))}
          formatear={(valor) => `${valor.toLocaleString('es-BO')} ${valor === 1 ? 'venta' : 'ventas'}`} /></Col>
        <Col lg={6}><GraficoBarras titulo="Promedio cobrado por día de la semana"
          descripcion="Incluye los días sin ventas para comparar de forma justa semanas completas o parciales."
          datos={semanaOrdenada} formatear={dinero}
          controles={<div className="d-flex gap-2 flex-wrap mb-3" role="group" aria-label="Orden del promedio por día de la semana">
            <Button size="sm" variant={ordenSemana === 'asc' ? 'primary' : 'outline-primary'}
              aria-pressed={ordenSemana === 'asc'} onClick={() => setOrdenSemana('asc')}>Ascendente</Button>
            <Button size="sm" variant={ordenSemana === 'desc' ? 'primary' : 'outline-primary'}
              aria-pressed={ordenSemana === 'desc'} onClick={() => setOrdenSemana('desc')}>Descendente</Button>
            <Button size="sm" variant={ordenSemana === 'original' ? 'secondary' : 'outline-secondary'}
              aria-pressed={ordenSemana === 'original'} onClick={() => setOrdenSemana('original')}>Restaurar</Button>
          </div>} /></Col>
      </Row>
      {!('ranking_productos' in reporte) && <Alert variant="warning">
        Para ver los menos vendidos, aplica la migración 013 de reportes.
      </Alert>}
      <Form.Check id="comparar-periodos" className="mb-3" label="Comparar con otro período"
        checked={comparar} onChange={(evento) => {
          setComparar(evento.target.checked); setPeriodoPrevio(null); setErrorFechas('')
        }} />
      {comparar && <Form onSubmit={consultarComparacion} className="d-flex gap-3 flex-wrap align-items-end mb-3">
        <Form.Group controlId="comparar-desde"><Form.Label>Comparar desde</Form.Label>
          <Form.Control type="date" required value={desdePrevio}
            onChange={(evento) => setDesdePrevio(evento.target.value)} /></Form.Group>
        <Form.Group controlId="comparar-hasta"><Form.Label>Comparar hasta</Form.Label>
          <Form.Control type="date" required min={desdePrevio || undefined} value={hastaPrevio}
            onChange={(evento) => setHastaPrevio(evento.target.value)} /></Form.Group>
        <Button type="submit" disabled={previa.cargando}>Comparar</Button>
        <Form.Text>Usa la misma cantidad de días en ambos períodos.</Form.Text>
      </Form>}
      {errorFechas && <Alert variant="danger">{errorFechas}</Alert>}
      {comparar && <EstadoConsulta {...previa} />}
      {anterioresListos && <>
        <h3 className="h5">Comparación de períodos</h3>
        <p>Período principal: {rango.desde} a {rango.hasta}. Comparación: {periodoPrevio.desde} a {periodoPrevio.hasta}.</p>
        <Row className="g-3 mb-4">
          <Col md={4}><Card body><h4 className="h6">Ingresos</h4>
            <p className="mb-1">{dinero(reporte.total)} frente a {dinero(datosPrevios.total)}</p>
            <strong>{cambio(reporte.total, datosPrevios.total)}</strong></Card></Col>
          <Col md={4}><Card body><h4 className="h6">Número de ventas</h4>
            <p className="mb-1">{reporte.cantidad} frente a {datosPrevios.cantidad}</p>
            <strong>{cambio(reporte.cantidad, datosPrevios.cantidad)}</strong></Card></Col>
          <Col md={4}><Card body><h4 className="h6">Promedio por venta</h4>
            <p className="mb-1">{dinero(promedio(reporte))} frente a {dinero(promedio(datosPrevios))}</p>
            <strong>{cambio(promedio(reporte), promedio(datosPrevios))}</strong></Card></Col>
        </Row>
        <Row className="g-3 mb-4"><Col lg={6}><GraficoBarras titulo="Ingresos de los dos períodos"
          descripcion="Total cobrado en intervalos de igual duración."
          datos={[{ clave: 'principal', etiqueta: 'Período principal', valor: Number(reporte.total) },
            { clave: 'comparacion', etiqueta: 'Período de comparación', valor: Number(datosPrevios.total) }]}
          formatear={dinero} /></Col></Row>
      </>}
    </>}
    <hr className="my-4" />
    <h3 className="h5">Ingresos por mes del año</h3>
    <Form onSubmit={consultarAnio} className="d-flex gap-3 align-items-end flex-wrap mb-3">
      <Form.Group controlId="reporte-anio"><Form.Label>Año</Form.Label>
        <Form.Control type="number" min="2000" max={anioActual} required value={anio}
          onChange={(evento) => setAnio(evento.target.value)} /></Form.Group>
      <Button type="submit" disabled={anual.cargando}>Consultar año</Button>
    </Form>
    <EstadoConsulta {...anual} />
    {anioConsultado && datosAnuales && !anual.cargando && !anual.error && <>
      <Row className="g-3 mb-3"><Col md={4}><Card body><h4 className="h6">Total cobrado en {anioConsultado}</h4>
        <strong className="fs-3">{dinero(datosAnuales.total)}</strong></Card></Col></Row>
      <OrdenReporte titulo="ventas mensuales" opciones={[["mes", "Mes"], ["total", "Total cobrado"]]}
        {...ordenAnual} cambiar={(campo, direccion) => setOrdenAnual({ campo, direccion })} />
      <Row className="g-3 mb-4"><Col lg={8}><GraficoBarras titulo={`Ventas mensuales de ${anioConsultado}`}
        descripcion="Total cobrado por mes; los meses sin ventas se muestran con cero."
        datos={mesesOrdenados} formatear={dinero} /></Col></Row>
    </>}
  </>
}
