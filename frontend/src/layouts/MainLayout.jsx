import { Outlet, Link, NavLink, useNavigate } from 'react-router-dom'
import { Container, Nav, Navbar, Button, Alert } from 'react-bootstrap'
import { useContext } from 'react'
import { CartContext } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
export default function MainLayout() {
  const { totalItems } = useContext(CartContext)
  const { usuario, tieneRol, cerrarSesion, errorSesion } = useAuth()
  const navigate = useNavigate()
  function salir() { cerrarSesion(); navigate('/') }
  return <div className="app-shell">
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <Navbar className="site-navbar" expand="lg" collapseOnSelect><Container>
      <Navbar.Brand as={Link} to="/" className="brand-mark"><span className="brand-seal" aria-hidden="true">m.</span><span><span className="brand-overline">Pizzería</span><span className="brand-name">Muñeco</span></span></Navbar.Brand>
      <Navbar.Toggle aria-controls="main-navigation" aria-label="Abrir o cerrar menú" /><Navbar.Collapse id="main-navigation"><Nav className="ms-auto align-items-lg-center">
        <Nav.Link as={NavLink} end to="/" eventKey="inicio">Inicio</Nav.Link><Nav.Link as={NavLink} to="/catalogo" eventKey="catalogo">Catálogo</Nav.Link>
        <Nav.Link as={NavLink} to="/carrito" eventKey="carrito" className="cart-link">Carrito <span className="cart-count">({totalItems})</span></Nav.Link>
        {tieneRol('CLIENTE') && <Nav.Link as={NavLink} to="/mis-pedidos" eventKey="pedidos">Mis pedidos</Nav.Link>}
        {tieneRol('ADMINISTRADOR', 'VENDEDOR') && <Nav.Link as={NavLink} to="/operacion" eventKey="operacion">Panel operativo</Nav.Link>}
        {usuario ? <><Navbar.Text className="session-name mx-lg-2">{usuario.nombre}</Navbar.Text><Button variant="outline-primary" size="sm" onClick={salir}>Cerrar sesión</Button></>
          : <Nav.Link as={NavLink} to="/login" eventKey="login" className="login-link">Iniciar sesión</Nav.Link>}
      </Nav></Navbar.Collapse>
    </Container></Navbar>
    <Container as="main" id="contenido" tabIndex={-1} className="site-main">{errorSesion && usuario && <Alert variant="warning">{errorSesion}</Alert>}<Outlet /></Container>
    <footer className="site-footer"><Container className="footer-content">
      <div><Link to="/" className="footer-brand">Pizzería Muñeco<span aria-hidden="true">.</span></Link><p>Una buena pizza se comparte.</p></div>
      <Link to="/catalogo">Encuentra tu próxima favorita <span aria-hidden="true">↗</span></Link>
      <span className="footer-note">Del menú a tu mesa.</span>
    </Container></footer>
  </div>
}
