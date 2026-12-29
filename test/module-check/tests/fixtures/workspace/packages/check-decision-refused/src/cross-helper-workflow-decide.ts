import { settleOrder } from '@fixture/decision-barrel'
import { Workflow } from '@systemfsoftware/effect-machine'

const command = { quantity: 1, onHand: 1 }
export function decideOrder() {
  return Workflow.decide(settleOrder, command)
}
