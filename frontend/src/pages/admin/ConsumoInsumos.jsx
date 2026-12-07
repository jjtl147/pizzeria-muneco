import { useState } from 'react'
import { Alert, Button, Form, Table } from 'react-bootstrap'
import useConsulta from '../../hooks/useConsulta'
import EstadoConsulta from '../../components/EstadoConsulta'
import OrdenReporte from '../../components/OrdenReporte'

const cantidad = (valor) => Number(valor).toLocaleString('es-BO', { maximumFractionDigits: 3 })

export default function ConsumoInsumos() {
  const [fecha, setFecha] = useState('')
  const [semana, setSemana] = useState('')
  const [orden, setOrden] = useState({ campo: 'consumido', direccion: 'desc' })
  const consulta = useConsulta(semana ? `/api/reportes/consumo-insumos?${new URLSearchParams({ semana })}` : null)

  function consultar(evento) {
    evento.preventDefault()
    if (semana === fecha) consulta.recargar()
    else setSemana(fecha)
  }

  return <>
    <h2 className="h4">Consumo semanal de insumos</h2>
    <p className="text-secondary">Consulta una semana de lunes a domingo en horario de Bolivia. Las cantidades se calculan con las recetas aplicadas a cada pedido.</p>
    <Form onSubmit={consultar} className="d-flex gap-3 flex-wrap mb-4">
      <Form.Group controlId="consumo-semana"><Form.Label>Una fecha de la semana</Form.Label>
        <Form.Control type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </Form.Group>
      <Button className="align-self-end" type="submit" disabled={consulta.cargando}>Consultar consumo</Button>
      <Button className="align-self-end" variant="outline-secondary" onClick={() => { setFecha(''); setSemana('') }}>Limpiar consulta</Button>
    </Form>
    {!semana && <Alert variant="info">Selecciona una fecha para consultar el consumo semanal.</Alert>}
    <EstadoConsulta {...consulta} />
    {semana && !consulta.cargando && !consulta.error && <>
      <h3 className="h5">Del {consulta.desde} al {consulta.hasta}</h3>
      <p>Consumido: recetas de pedidos entregados durante la semana. Reservado: pedidos confirmados en esa semana, todavía sin entregar ni cancelar.</p>
      <p className="text-secondary">Los pedidos sin receta y los anteriores a la incorporación de insumos no tienen cantidades registradas. Los ajustes manuales de stock no se cuentan como consumo.</p>
      {consulta.data.length === 0 ? <Alert variant="info">No hay consumo ni reservas de insumos registrados para esta semana.</Alert>
        : <><OrdenReporte titulo="consumo de insumos" opciones={[["consumido", "Consumido"], ["reservado", "Reservado pendiente"], ["nombre_insumo", "Insumo"]]}
          {...orden} cambiar={(campo, direccion) => setOrden({ campo, direccion })} />
          <Table responsive striped><thead><tr><th>Insumo</th><th>Unidad</th><th>Consumido</th><th>Reservado pendiente</th></tr></thead>
          <tbody>{[...consulta.data].sort((a, b) => {
            const diferencia = orden.campo === 'nombre_insumo'
              ? a.nombre_insumo.localeCompare(b.nombre_insumo, 'es')
              : Number(a[orden.campo]) - Number(b[orden.campo])
            return (orden.direccion === 'asc' ? 1 : -1) * diferencia || a.nombre_insumo.localeCompare(b.nombre_insumo, 'es')
          }).map((fila) => <tr key={`${fila.insumo_id}-${fila.nombre_insumo}-${fila.unidad}`}>
            <td>{fila.nombre_insumo}</td><td>{fila.unidad}</td><td>{cantidad(fila.consumido)}</td><td>{cantidad(fila.reservado)}</td>
          </tr>)}</tbody>
        </Table></>}
    </>}
  </>
}
