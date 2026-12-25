import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Reserved: unique symbol = Symbol.for('shop/Reserved')

class Priced {
  readonly _tag = 'Priced'
  readonly [Reserved] = Reserved
  constructor(readonly amount: number) {}
}

class Backordered {
  readonly _tag = 'Backordered'
  readonly [Reserved] = Reserved
  constructor(readonly short: number) {}
}

const fits = (requested: number, onHand: number): boolean => requested <= onHand

export const priceOrder = Workflow.make({
  command: Schema.Struct({ requested: Schema.Int, onHand: Schema.Int }),
  decision: Schema.Union([Priced, Backordered]),
  error: Schema.Never,
  decide: ({ requested, onHand }) =>
    Match.value(fits(requested, onHand)).pipe(
      Match.when(true, () => Result.succeed(Priced.make({ amount: requested }))),
      Match.when(false, () => Result.succeed(Backordered.make({ short: requested - onHand }))),
      Match.exhaustive,
    ),
})
