import { Effect } from 'effect'

export const loadOrderLabel = Effect.fn('orders.label')(function*(orderId: string) {
  const trimmed = orderId.trim()
  return `order:${trimmed}`
})
