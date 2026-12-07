import { Button, Form } from 'react-bootstrap'

export default function OrdenReporte({ titulo, opciones, campo, direccion, cambiar }) {
  return <div className="d-flex gap-2 align-items-end flex-wrap mb-2" aria-label={`Ordenar ${titulo}`}>
    <Form.Group controlId={`orden-${titulo.replaceAll(' ', '-')}`}>
      <Form.Label className="mb-1">Ordenar por</Form.Label>
      <Form.Select size="sm" value={campo} onChange={(evento) => cambiar(evento.target.value, direccion)}>
        {opciones.map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
      </Form.Select>
    </Form.Group>
    <Button size="sm" variant={direccion === 'asc' ? 'primary' : 'outline-primary'}
      aria-pressed={direccion === 'asc'} onClick={() => cambiar(campo, 'asc')}>Ascendente</Button>
    <Button size="sm" variant={direccion === 'desc' ? 'primary' : 'outline-primary'}
      aria-pressed={direccion === 'desc'} onClick={() => cambiar(campo, 'desc')}>Descendente</Button>
  </div>
}
