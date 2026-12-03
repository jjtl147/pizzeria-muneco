import { NavLink, Outlet } from 'react-router-dom'
import { Nav } from 'react-bootstrap'
import { useAuth } from '../context/AuthContext'
export default function OperacionLayout() {
  const { tieneRol } = useAuth()
  return <div className="operation-page"><header className="operation-header"><div><p className="section-kicker">Pizzería Muñeco · Gestión</p><h1>Panel operativo</h1><p className="mb-0 text-secondary">Todo listo para organizar una buena jornada.</p></div><span className="operation-label">{tieneRol('ADMINISTRADOR') ? 'Administración' : 'Ventas y pedidos'}</span></header><Nav variant="pills" className="operation-nav gap-2 mb-4 flex-wrap" aria-label="Secciones del panel operativo">
    <Nav.Link as={NavLink} end to="/operacion">Pedidos</Nav.Link>
    <Nav.Link as={NavLink} to="/operacion/ventas">Ventas</Nav.Link>
    {tieneRol('ADMINISTRADOR') && <>
      <Nav.Link as={NavLink} to="/operacion/productos">Productos</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/categorias">Categorías</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/inventario">Inventario</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/cupones">Cupones</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/proveedores">Proveedores</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/insumos">Insumos</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/recetas">Recetas</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/consumo-insumos">Consumo de insumos</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/usuarios">Usuarios y roles</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/reportes">Reportes</Nav.Link>
      <Nav.Link as={NavLink} to="/operacion/asistente">Asistente</Nav.Link>
    </>}
  </Nav><Outlet /></div>
}
