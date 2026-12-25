import { releaseStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  return Effect.match(yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 }), {
    onSuccess: (answer) => answer,
    onFailure: () => 0,
  })
})
