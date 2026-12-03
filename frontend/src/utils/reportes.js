const MILISEGUNDOS_DIA = 86400000

export function fechaUtc(valor) {
  return new Date(`${valor}T00:00:00Z`)
}

export function diasInclusivos(desde, hasta) {
  return Math.round((fechaUtc(hasta) - fechaUtc(desde)) / MILISEGUNDOS_DIA) + 1
}

export function fechasValidas(desde, hasta) {
  const dias = diasInclusivos(desde, hasta)
  return Number.isFinite(dias) && dias >= 1 && dias <= 366
}

export function variacionPorcentual(actual, anterior) {
  const base = Number(anterior)
  return base > 0 ? (Number(actual) - base) / base * 100 : null
}

export function productosMenosVendidos(reporte) {
  return [...(reporte?.ranking_productos || [])]
    .sort((a, b) => Number(a.cantidad) - Number(b.cantidad)
      || String(a.nombre).localeCompare(String(b.nombre))
      || String(a.tamano || '').localeCompare(String(b.tamano || '')))
    .slice(0, 5)
}

export function ventasPorSemana(reporte, desde, hasta) {
  const etiquetas = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
  const cobrado = Array(7).fill(0)
  const apariciones = Array(7).fill(0)
  for (const fila of reporte?.por_dia || []) {
    const dia = (fechaUtc(fila.fecha).getUTCDay() + 6) % 7
    cobrado[dia] += Number(fila.total)
  }
  for (let fecha = fechaUtc(desde), fin = fechaUtc(hasta); fecha <= fin; fecha.setUTCDate(fecha.getUTCDate() + 1)) {
    apariciones[(fecha.getUTCDay() + 6) % 7] += 1
  }
  return etiquetas.map((etiqueta, indice) => ({ clave: indice, etiqueta,
    valor: apariciones[indice] ? cobrado[indice] / apariciones[indice] : 0,
    presente: apariciones[indice] > 0 }))
    .filter((fila) => fila.presente)
}

export function ventasPorMes(reporte, anio) {
  const etiquetas = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
  const total = Array(12).fill(0)
  for (const fila of reporte?.por_dia || []) {
    if (fila.fecha.startsWith(`${anio}-`)) total[Number(fila.fecha.slice(5, 7)) - 1] += Number(fila.total)
  }
  return etiquetas.map((etiqueta, indice) => ({ clave: indice, etiqueta, valor: total[indice] }))
}
