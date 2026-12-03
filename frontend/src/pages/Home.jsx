import { Link } from 'react-router-dom'
import { Button, Row, Col, Card, Alert, Spinner } from 'react-bootstrap'
import useProductos from '../hooks/useProductos'
import { agruparProductos, dinero } from '../utils/formato'
import PizzaArt from '../components/PizzaArt'
import ProductImage from '../components/ProductImage'

export default function Home() {
  const { productos, cargando, error, reintentarCarga } = useProductos()
  const destacados = agruparProductos(productos).slice(0, 3)
  return <div className="home-page">
    <section className="home-hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="section-kicker"><span className="kicker-line" />Bienvenido a la mesa de Muñeco</p>
        <h1 id="hero-title">Hay momentos<br />que piden <em>pizza.</em></h1>
        <p className="hero-description">Tu sabor favorito, una buena compañía y una pizza al centro. El próximo buen momento empieza aquí.</p>
        <div className="hero-actions"><Button as={Link} to="/catalogo" size="lg">Explorar el menú <span aria-hidden="true">↗</span></Button><Link to="/carrito" className="hero-secondary">Ver mi carrito <span aria-hidden="true">→</span></Link></div>
        <div className="hero-signature"><span aria-hidden="true">✳</span><p>Para el antojo de hoy.<br /><strong>Y para compartir siempre.</strong></p></div>
      </div>
      <div className="hero-visual"><span className="hero-visual-caption">El centro de los buenos momentos</span><PizzaArt /><span className="hero-stamp">Hecha para<br /><strong>compartir</strong><span aria-hidden="true">✳</span></span><span className="hero-visual-note">La ilustración abre el apetito. Tú eliges el sabor.</span></div>
    </section>
    <div className="brand-ribbon" aria-hidden="true"><span>Buen sabor</span><b>✳</b><span>Buena compañía</span><b>✳</b><span>Muñeco en tu mesa</span></div>
    <section className="home-menu" aria-labelledby="destacados-title">
      <div className="section-heading"><div><p className="section-kicker">Un vistazo al menú</p><h2 id="destacados-title">El antojo empieza por aquí.</h2></div><Button as={Link} to="/catalogo" variant="outline-primary">Ver todas <span aria-hidden="true">↗</span></Button></div>
      {cargando && <div className="loading-state"><Spinner animation="border" role="status"><span className="visually-hidden">Cargando productos...</span></Spinner><p>Preparando el menú…</p></div>}
      {!cargando && error && <Alert variant="danger"><p>{error}</p><Button variant="outline-danger" onClick={reintentarCarga}>Reintentar</Button></Alert>}
      {!cargando && !error && productos.length === 0 && <Alert variant="info">No hay productos disponibles en este momento.</Alert>}
      {!cargando && !error && <Row xs={1} md={3} className="g-4">{destacados.map((variantes) => {
        const producto = variantes[0]
        const menorPrecio = Math.min(...variantes.map((p) => Number(p.precio)))
        return <Col key={producto.id}><Card className="product-card showcase-card h-100">
          <ProductImage src={producto.imagen} nombre={producto.nombre} />
          <Card.Body className="d-flex flex-column"><p className="product-eyebrow">Del menú de Muñeco</p><Card.Title as="h3">{producto.nombre}</Card.Title><Card.Text className="text-secondary flex-grow-1">{producto.descripcion}</Card.Text>
            <div className="showcase-bottom"><strong className="product-price">{variantes.some((p) => p.especial && p.especial.regla_precio !== 'FIJO') ? 'Arma tu combinación' : <>{variantes.length > 1 && <small>Desde </small>}{dinero(menorPrecio)}</>}</strong><Link to="/catalogo" aria-label={`Ver ${producto.nombre} en el catálogo`} className="product-arrow">↗</Link></div>
          </Card.Body></Card></Col>
      })}</Row>}
    </section>
    <section className="how-section" aria-labelledby="pasos-title"><div className="section-heading"><div><p className="section-kicker">Así de fácil</p><h2 id="pasos-title">Del antojo al primer bocado.</h2></div><p className="text-secondary mb-0">Tú eliges. Nosotros seguimos el pedido.</p></div>
      <Row xs={1} md={3} className="g-4">{[
        ['01', 'Encuentra tu favorita', 'Recorre el menú y elige el sabor y el tamaño que van contigo.'],
        ['02', 'Hazla parte del plan', 'Añade tus productos al carrito y elige si comerás aquí o lo llevarás.'],
        ['03', 'Sigue tu pedido', 'Consulta su estado desde Mis pedidos. La mesa ya puede ir tomando forma.'],
      ].map(([numero, titulo, texto]) => <Col key={numero}><div className="order-step"><span className="step-number">{numero}</span><h3>{titulo}</h3><p>{texto}</p></div></Col>)}</Row>
    </section>
  </div>
}
