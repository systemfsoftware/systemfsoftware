import { releaseStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

const shelf = { label: 'a' }

export const run = Effect.fn('run')(
  { self: shelf },
  function*() {
    const outcome = yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 })
    return Match.value(outcome).pipe(Match.tagsExhaustive({
      Released: ({ quantity }) => quantity,
      Held: ({ quantity }) => quantity,
    }))
  },
  Effect.orDie,
)
