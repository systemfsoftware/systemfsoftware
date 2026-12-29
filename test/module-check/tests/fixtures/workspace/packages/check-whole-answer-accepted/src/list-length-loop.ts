import { reserveLines } from '@fixture/whole-answer-decisions'
import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const run = Effect.fn('run')(function*() {
  const lines = yield* Workflow.decide(reserveLines, { order: 'stock' })
  if (lines.length === 0) return [] as string[]
  return lines.map((line) => line._tag)
})
