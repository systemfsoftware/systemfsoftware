import { settleOrder } from '@fixture/decision-barrel'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
import { priceOrder } from './price.workflow.js'

export const runOrder = Effect.fn('order.run')(function*(request: { requested: number; onHand: number }) {
  const first = yield* Workflow.decide(priceOrder, { requested: request.requested, onHand: request.onHand })
  const second = yield* Workflow.decide(settleOrder, { quantity: request.requested, onHand: request.onHand })
  return { first, second }
})
