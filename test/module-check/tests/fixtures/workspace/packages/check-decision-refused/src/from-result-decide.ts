import { Effect } from 'effect'
import { checkStock } from './stock.workflow.js'

const command = { id: 'order' }
export const result = Effect.fromResult(checkStock.decide(command))
