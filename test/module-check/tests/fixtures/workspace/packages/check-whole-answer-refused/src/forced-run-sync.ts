import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  return Effect.runSync(yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 }))
})
