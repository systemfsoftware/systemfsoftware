import { settleOrder } from '@fixture/decision-barrel'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

const command = { quantity: 1, onHand: 1 }
export const run = Effect.fn('order.run')(function*() {
  return yield* Effect.gen(function*() {
    return yield* Workflow.decide(settleOrder, command)
  })
})
