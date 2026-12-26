import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ quantity: Schema.Int, onHand: Schema.Int })
const Reserved = Schema.TaggedStruct('Reserved', { quantity: Schema.Int })
const Backordered = Schema.TaggedStruct('Backordered', { short: Schema.Int })

export const reserveStock = Workflow.make({
  command: Command,
  decision: Schema.Union([Reserved, Backordered]),
  error: Schema.Never,
  decide: ({ quantity, onHand }) =>
    Match.value(quantity <= onHand).pipe(
      Match.when(true, () => Result.succeed(Reserved.make({ quantity }))),
      Match.when(false, () => Result.succeed(Backordered.make({ short: quantity - onHand }))),
      Match.exhaustive,
    ),
})
