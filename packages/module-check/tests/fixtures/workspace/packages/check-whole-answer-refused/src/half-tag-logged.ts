import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  yield* Effect.logInfo(outcome._tag)
  return Match.value(outcome).pipe(Match.tagsExhaustive({
    Reserved: ({ quantity }) => quantity,
    Backordered: ({ short }) => short,
  }))
})
