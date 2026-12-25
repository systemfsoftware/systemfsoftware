import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'

export const op = Effect.fn('op')(function*(w: any) {
  return yield* Workflow.decide(w, {})
})
