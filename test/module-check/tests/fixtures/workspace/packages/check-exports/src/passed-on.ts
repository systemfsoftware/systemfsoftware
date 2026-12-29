import { type OrderId, orderId } from './order-id.js'

export type { OrderId } from './order-id.js'
export { orderId }
export const orderKey = (id: OrderId) => `order:${orderId(id)}`
