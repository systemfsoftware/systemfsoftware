import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ quantity: Schema.Int, onHand: Schema.Int })
const Moving = Schema.TaggedUnion({ Moved: { quantity: Schema.Int }, Kept: { quantity: Schema.Int } })

export const moveStock = Workflow.make({
  command: Command,
  decision: Moving,
  error: Schema.Never,
  decide: ({ quantity, onHand }) =>
    Match.value(quantity <= onHand).pipe(
      Match.when(true, () => Result.succeed(Moving.cases.Moved.make({ quantity }))),
      Match.when(false, () => Result.succeed(Moving.cases.Kept.make({ quantity: onHand }))),
      Match.exhaustive,
    ),
})
