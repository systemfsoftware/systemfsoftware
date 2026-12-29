import { releaseStock } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, flow, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const outcome = yield* Workflow.decide(releaseStock, { quantity: 2, onHand: 1 })
  return Match.value(outcome).pipe(Match.tagsExhaustive({
    Released: ({ quantity }) => quantity,
    Held: ({ quantity }) => quantity,
  }))
}, flow(Effect.withSpan('release'), Effect.mapError((error) => ({ error }))))
