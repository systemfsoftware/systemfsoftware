import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const first = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  const second = yield* Workflow.decide(reserveStock, { quantity: 3, onHand: 1 })
  return Match.value(first).pipe(Match.tagsExhaustive({
    Reserved: () => 1,
    Backordered: () => 2,
  }))
})
