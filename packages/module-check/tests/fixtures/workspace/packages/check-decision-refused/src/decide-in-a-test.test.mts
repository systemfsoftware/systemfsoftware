import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
import { checkStock } from './stock.workflow.js'

export const run = Effect.fn('test.run')(function*() {
  return yield* Workflow.decide(checkStock, { quantity: 1, onHand: 1 })
})
