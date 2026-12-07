import { useId } from 'react'
import { Card } from 'react-bootstrap'
import './GraficoBarras.css'

export default function GraficoBarras({ titulo, descripcion, datos, formatear, controles }) {
  const tituloId = useId()
  const maximo = Math.max(0, ...datos.map((d) => d.valor))
  return <Card className="h-100"><Card.Body>
    <h3 id={tituloId} className="h5">{titulo}</h3>
    <p className="small text-secondary">{descripcion}</p>
    {controles}
    {datos.length === 0 ? <p className="text-secondary mb-0">No hay datos para este período.</p>
      : <ul className="report-chart" aria-labelledby={tituloId}>
        {datos.map((d) => <li key={d.clave} className="report-chart-row">
          <div className="report-chart-label"><span>{d.etiqueta}</span><strong>{formatear(d.valor)}</strong></div>
          <div className="report-chart-track" aria-hidden="true"><div className="report-chart-bar" style={{ width: `${maximo ? d.valor / maximo * 100 : 0}%` }} /></div>
        </li>)}
      </ul>}
  </Card.Body></Card>
}
