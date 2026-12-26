import { Workflow } from '@systemfsoftware/effect-machine'
import { Match, Result, Schema } from 'effect'

const Reservation: unique symbol = Symbol.for('shop/Reservation')

class Priced {
  readonly _tag = 'Priced'
  readonly [Reservation] = Reservation
  constructor(readonly amount: number) {}
}

class Backordered {
  readonly _tag = 'Backordered'
  readonly [Reservation] = Reservation
  constructor(readonly short: number) {}
}

class Refused {
  readonly _tag = 'Refused'
  readonly [Reservation] = Reservation
}

const fits = (requested: number, onHand: number): boolean => requested <= onHand
const shortfall = (requested: number, onHand: number): number => requested - onHand

export const priceOrder = Workflow.make<
  { readonly requested: number; readonly onHand: number; readonly allowed: boolean },
  Priced | Backordered | Refused
>({
  name: 'fixture.decision',
  decide: ({ requested, onHand, allowed }) =>
    Match.value(allowed).pipe(
      Match.when(false, () => Result.succeed(Refused.make({}))),
      Match.when(true, () =>
        Match.value(fits(requested, onHand)).pipe(
          Match.when(true, () => Result.succeed(Priced.make({ amount: requested }))),
          Match.when(false, () => Result.succeed(Backordered.make({ short: shortfall(requested, onHand) }))),
          Match.exhaustive,
        )),
      Match.exhaustive,
    ),
})
