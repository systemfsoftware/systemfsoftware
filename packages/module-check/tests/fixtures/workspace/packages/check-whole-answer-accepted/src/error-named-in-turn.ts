import { releaseStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(
  function*() {
    const outcome = yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 })
    return Match.value(outcome).pipe(Match.tagsExhaustive({
      Released: ({ quantity }) => quantity,
      Held: ({ quantity }) => quantity,
    }))
  },
  (self) =>
    self.pipe(
      Effect.catchTag('StockMissing', () => Effect.succeed(0)),
      Effect.catchTags({ StockLocked: () => Effect.succeed(1) }),
      Effect.ignore,
    ),
)
