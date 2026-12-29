import { settleOrder } from '@fixture/decision-barrel'
import { Workflow } from '@systemfsoftware/effect-machine'

const command = { quantity: 1, onHand: 1 }
export const results = [1, 2].map(() => Workflow.decide(settleOrder, command))
