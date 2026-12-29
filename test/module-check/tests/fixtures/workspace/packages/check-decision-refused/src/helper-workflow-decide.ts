import { Workflow } from '@systemfsoftware/effect-machine'
import { checkStock } from './stock.workflow.js'

const command = { id: 'order' }
export function decideOrder() {
  return Workflow.decide(checkStock, command)
}
