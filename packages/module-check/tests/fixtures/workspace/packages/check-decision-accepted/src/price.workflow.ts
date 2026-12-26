import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Command = Schema.Struct({ requested: Schema.Int, onHand: Schema.Int })
const Priced = Schema.TaggedStruct('Priced', { amount: Schema.Int })
const Backordered = Schema.TaggedStruct('Backordered', { short: Schema.Int })
const Refused = Schema.TaggedStruct('Refused', {})

const fits = (requested: number, onHand: number): boolean => requested <= onHand
const shortfall = (requested: number, onHand: number): number => requested - onHand

export const priceOrder = Workflow.make<
  typeof Command.Type,
  typeof Priced.Type | typeof Backordered.Type | typeof Refused.Type
>({
  name: 'fixture.decision',
  decide: ({ requested, onHand }) =>
    Match.value(fits(requested, onHand)).pipe(
      Match.when(true, () => Result.succeed(Priced.make({ amount: requested }))),
      Match.when(false, () =>
        requested <= 0
          ? Result.succeed(Refused.make({}))
          : Result.succeed(Backordered.make({ short: shortfall(requested, onHand) }))),
      Match.exhaustive,
    ),
})
