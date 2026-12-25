import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
import { checkStock } from './stock.workflow.js'

const command = { id: 'order' }
export const run = Effect.fn('order.run')(function*() {
  return yield* Effect.suspend(() => Workflow.decide(checkStock, command))
})
