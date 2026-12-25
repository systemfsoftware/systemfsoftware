import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match, pipe } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  return pipe(
    outcome,
    Match.value,
    Match.tagsExhaustive({
      Reserved: () => 1,
      Backordered: () => 2,
    }),
  )
})
