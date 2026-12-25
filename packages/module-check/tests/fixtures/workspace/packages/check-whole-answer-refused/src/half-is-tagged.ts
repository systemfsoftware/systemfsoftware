import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Predicate } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  return Predicate.isTagged(outcome, 'Reserved') ? 1 : 0
})
