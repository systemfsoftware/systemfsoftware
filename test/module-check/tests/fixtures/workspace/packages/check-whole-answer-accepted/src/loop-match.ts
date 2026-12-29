import { reserveStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(reserveStock, { quantity: 2, onHand: 1 })
  let total = 0
  for (let index = 0; index < 2; index += 1) {
    total += Match.value(outcome).pipe(Match.tagsExhaustive({
      Reserved: () => 1,
      Backordered: () => 2,
    }))
  }
  return total
})
