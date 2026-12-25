import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  return Match.value(outcome).pipe(
    Match.tag('Reserved', ({ quantity }) => quantity),
    Match.tag('Backordered', ({ short }) => short),
    Match.orElseAbsurd,
  )
})
