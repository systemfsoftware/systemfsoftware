import { checkStock } from './stock.workflow.js'

const command = { id: 'order' }
export const result = checkStock.decide(command)
