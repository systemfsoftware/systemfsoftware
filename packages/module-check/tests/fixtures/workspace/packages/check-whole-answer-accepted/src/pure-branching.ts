import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

const bucket = (quantity: number): string => quantity > 5 ? 'many' : quantity > 0 ? 'some' : 'none'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  return Match.value(outcome).pipe(Match.tagsExhaustive({
    Reserved: ({ quantity }) => bucket(quantity),
    Backordered: ({ short }) => bucket(short),
  }))
})
