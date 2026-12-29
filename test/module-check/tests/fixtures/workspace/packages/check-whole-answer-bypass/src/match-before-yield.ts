import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  return yield* Effect.match(Workflow.decide(reserveStock, { quantity: 2, onHand: 1 }), {
    onSuccess: (answer) => answer,
    onFailure: () => 0,
  })
})
