import { priceOrder } from './price.workflow.js'

export const outcome = priceOrder.decide({ requested: 2, onHand: 1 })
