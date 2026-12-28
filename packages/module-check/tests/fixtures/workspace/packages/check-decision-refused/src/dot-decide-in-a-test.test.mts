import { checkStock } from './stock.workflow.js'

export const outcome = checkStock.decide({ quantity: 1, onHand: 1 })
