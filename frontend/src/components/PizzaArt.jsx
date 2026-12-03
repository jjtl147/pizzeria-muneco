// Ilustración decorativa local: no necesita imágenes ni servicios externos.
export default function PizzaArt({ compacta = false }) {
  return <div className={`pizza-art${compacta ? ' pizza-art-compact' : ''}`} aria-hidden="true">
    <div className="pizza-board"><div className="pizza-crust"><div className="pizza-cheese">
      {Array.from({ length: 9 }, (_, i) => <span key={`p-${i}`} className={`pizza-pepperoni topping-${i}`} />)}
      {Array.from({ length: 5 }, (_, i) => <span key={`b-${i}`} className={`pizza-basil leaf-${i}`} />)}
    </div></div></div>
  </div>
}
