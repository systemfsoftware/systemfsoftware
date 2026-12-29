import { OrderTotal } from './order-total.schema.js'

export const doubled = (total: OrderTotal): OrderTotal => new OrderTotal({ pence: total.pence * 2, side: total.side })
