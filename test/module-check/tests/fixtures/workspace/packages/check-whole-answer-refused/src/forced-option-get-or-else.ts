import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Option } from 'effect'

export const run = Effect.fn('run')(function*() {
  return Option.getOrElse(yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 }), () => 0)
})
