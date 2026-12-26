import type { Order } from './order.types.js'

export const skuOf = (order: Order): string => order.sku
