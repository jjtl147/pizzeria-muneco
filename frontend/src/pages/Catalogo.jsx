import { Row, Col, Spinner, Alert, Button } from 'react-bootstrap'
import useProductos from '../hooks/useProductos'
import ProductCard from '../components/ProductCard'
import { agruparProductos } from '../utils/formato'

export default function Catalogo() {
  const { productos, cargando, error, reintentarCarga } = useProductos()
  const grupos = agruparProductos(productos)
  return <div className="catalog-page">
    <header className="menu-header"><div><p className="section-kicker">La carta de Muñeco</p><h1>¿Qué se te antoja hoy?</h1><p>Elige tu favorito, encuentra tu tamaño y arma un buen plan.</p></div><span className="menu-seal" aria-hidden="true">Elige.<br />Comparte.<br /><em>Disfruta.</em></span></header>
    <div className="menu-toolbar"><h2>Nuestro menú</h2>{!cargando && !error && <span>{grupos.length} {grupos.length === 1 ? 'opción para elegir' : 'opciones para elegir'}</span>}</div>
    {cargando && <div className="loading-state"><Spinner animation="border" variant="primary" role="status"><span className="visually-hidden">Cargando productos...</span></Spinner><p>Cargando nuestro menú...</p></div>}
    {error && !cargando && <Alert variant="danger" className="my-4"><Alert.Heading>Error al cargar el menú</Alert.Heading><p>{error}</p><Button variant="outline-danger" onClick={reintentarCarga}>Reintentar</Button></Alert>}
    {!cargando && !error && productos.length === 0 && <Alert variant="info" className="my-4">No hay productos disponibles en este momento. Vuelve a consultar más tarde.</Alert>}
    {!cargando && !error && productos.length > 0 && <Row xs={1} sm={2} lg={3} xl={4} className="g-4">{grupos.map((variantes) => <Col key={variantes[0].id}><ProductCard variantes={variantes} productos={productos} /></Col>)}</Row>}
  </div>
}
