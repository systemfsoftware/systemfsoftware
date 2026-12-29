import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*(input: { quantity: number; onHand: number }) {
  const outcome = yield* Workflow.decide(reserveStock, input)
  const other = Match.value(input.quantity > 0).pipe(
    Match.when(true, () => 1),
    Match.when(false, () => 0),
    Match.orElse(() => 2),
  )
  const value = Match.value(outcome).pipe(Match.tagsExhaustive({
    Reserved: () => 1,
    Backordered: () => 2,
  }))
  return { value, other }
})
