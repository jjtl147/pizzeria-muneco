export const claveItem = (p) => `${p.id}:${(p.sabores || []).map((s) => s.id).sort((a, b) => a - b).join(',')}`
export const itemPedido = (p) => ({ producto_id: p.id, cantidad: p.cantidad,
  ...(p.sabores?.length ? { sabores: p.sabores.map((s) => s.id) } : {}) })
export function saboresDisponibles(producto, productos) {
  return productos.filter((p) => producto.especial?.sabores.includes(p.id) && !p.especial
    && p.activo !== false && p.tamano?.trim().toLowerCase() === producto.tamano?.trim().toLowerCase())
}
export function prepararEspecial(producto, ids, productos) {
  const sabores = saboresDisponibles(producto, productos).filter((p) => ids.includes(p.id))
  if (!producto.especial?.cantidades.includes(ids.length) || sabores.length !== ids.length) return null
  const precios = sabores.map((p) => Math.round(Number(p.precio) * 100))
  const regla = producto.especial.regla_precio
  const centavos = regla === 'MAYOR' ? Math.max(...precios)
    : regla === 'PROMEDIO' ? Math.round(precios.reduce((s, p) => s + p, 0) / precios.length)
      : Math.round(Number(producto.precio) * 100)
  return { ...producto, precio: centavos / 100,
    sabores: sabores.map((p) => ({ id: p.id, nombre: p.nombre, porcion: `1/${sabores.length}` })) }
}
