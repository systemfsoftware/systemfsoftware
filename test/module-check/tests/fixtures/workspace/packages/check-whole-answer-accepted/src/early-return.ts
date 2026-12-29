import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*(flag: boolean) {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  if (flag) return outcome
  return yield* Workflow.decide(reserveStock, { quantity: 3, onHand: 1 })
})
