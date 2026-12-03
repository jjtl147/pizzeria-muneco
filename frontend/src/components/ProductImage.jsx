import { useState } from 'react'
import PizzaArt from './PizzaArt'

export default function ProductImage({ src, nombre }) {
  const [fallida, setFallida] = useState(null)
  return <div className="product-image">
    {src && fallida !== src
      ? <img src={src} alt={nombre} loading="lazy" onError={() => setFallida(src)} />
      : <><PizzaArt compacta /><span className="product-image-label">Pizzería Muñeco</span><span className="visually-hidden">{nombre}: sin fotografía disponible</span></>}
  </div>
}
