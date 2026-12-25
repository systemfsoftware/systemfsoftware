import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  for (let index = 0; index < 2; index += 1) {
    if (outcome._tag === 'Reserved') return index
  }
  return 0
})
