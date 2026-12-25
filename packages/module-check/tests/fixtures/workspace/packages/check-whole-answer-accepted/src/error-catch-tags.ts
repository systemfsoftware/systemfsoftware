import { releaseStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(
  function*() {
    const outcome = yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 })
    return yield* Match.value(outcome).pipe(Match.tagsExhaustive({
      Released: ({ quantity }) => Effect.succeed(quantity),
      Held: ({ quantity }) => Effect.succeed(quantity),
    }))
  },
  Effect.catchTags({
    StockMissing: () => Effect.succeed(0),
    StockLocked: () => Effect.succeed(0),
  }),
)
