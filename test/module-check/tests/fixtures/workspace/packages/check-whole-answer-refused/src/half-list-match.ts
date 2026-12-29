import { reserveLines } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect, Match } from 'effect'

export const run = Effect.fn('run')(function*() {
  const lines = yield* Workflow.decide(reserveLines, { order: 'stock' })
  return Match.value(lines).pipe(Match.tagsExhaustive({}))
})
