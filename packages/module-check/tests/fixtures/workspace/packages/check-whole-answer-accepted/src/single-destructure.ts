import { markStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(markStock, { quantity: 2 })
  const { quantity } = outcome
  return quantity
})
