import { Workflow } from '@systemfsoftware/effect-machine'
import { Effect } from 'effect'
import { priceOrder } from './price.workflow.js'

export class OrderOperations {
  readonly run = Effect.fn('order.operations.run')({ self: this }, function*() {
    return yield* Workflow.decide(priceOrder, { requested: 1, onHand: 1 })
  })
}
