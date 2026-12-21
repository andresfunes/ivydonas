export const price = 450
export const deadline = Date.parse('2026-12-24T00:00:00-03:00')
export const active = () => Date.now() < deadline
export function quote(quantity) {
  if (!active() || !Number.isInteger(quantity) || quantity < 1 || quantity > 12) throw Error('Pedido no disponible')
  return price * quantity
}
