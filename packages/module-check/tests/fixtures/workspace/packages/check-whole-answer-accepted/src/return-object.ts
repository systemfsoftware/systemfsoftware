import { releaseStock, reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const first = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  const second = yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 })
  return { first, second }
})
