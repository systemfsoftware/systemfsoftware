import { orderId } from './order-id.js'

export { orderId }
export const formatMoney = (cents: number) => (cents / 100).toFixed(2)
