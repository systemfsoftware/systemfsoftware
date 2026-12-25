import { reserveLines } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const lines = yield* Workflow.decide(reserveLines, { order: 'stock' })
  const handled: string[] = []
  for (const line of lines.values()) {
    handled.push(line._tag)
  }
  return handled
})
