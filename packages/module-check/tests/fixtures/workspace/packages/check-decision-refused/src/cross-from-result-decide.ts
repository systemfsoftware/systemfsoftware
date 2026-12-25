import { settleOrder } from '@fixture/decision-barrel'
import { Effect } from 'effect'

const command = { quantity: 1, onHand: 1 }
export const result = Effect.fromResult(settleOrder.decide(command))
