import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  const value = Match.value(outcome).pipe(Match.tagsExhaustive({
    Reserved: () => 1,
    Backordered: () => 2,
  }))
  const pick = ((outcome: { quantity: number }) => outcome.quantity)({ quantity: 3 })
  return { value, pick }
})
