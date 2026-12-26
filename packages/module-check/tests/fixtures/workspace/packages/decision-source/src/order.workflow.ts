import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ quantity: Schema.Int, onHand: Schema.Int })
const Filled = Schema.TaggedStruct('Filled', { quantity: Schema.Int })
const Backordered = Schema.TaggedStruct('Backordered', { short: Schema.Int })
const Refused = Schema.TaggedStruct('Refused', {})

const enough = (quantity: number, onHand: number): boolean => quantity <= onHand
const shortage = (quantity: number, onHand: number): number => quantity - onHand

export const settleOrder = Workflow.make<
  typeof Command.Type,
  typeof Filled.Type | typeof Backordered.Type | typeof Refused.Type
>({
  name: 'fixture.decision',
  decide: ({ quantity, onHand }) =>
    Match.value(enough(quantity, onHand)).pipe(
      Match.when(true, () => Result.succeed(Filled.make({ quantity }))),
      Match.when(false, () =>
        quantity <= 0
          ? Result.succeed(Refused.make({}))
          : Result.succeed(Backordered.make({ short: shortage(quantity, onHand) }))),
      Match.exhaustive,
    ),
})
