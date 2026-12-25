import { moveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(moveStock, { quantity: 2, onHand: 1 })
  return outcome._tag === 'Moved' ? 1 : 0
})
