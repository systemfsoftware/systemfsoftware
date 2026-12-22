import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Layer, Match, Schema, Stream } from 'effect'
import { Charged, Declined, Payments, Refunded } from './payments.ts'
import { Issued, type Placed, Shop } from './shop.ts'

// The sale as the README teaches it. Each choice follows a sentence there, quoted beside it.

const Charging = Schema.TaggedStruct('Charging', {})
const Issuing = Schema.TaggedStruct('Issuing', { receipt: Schema.Finite })
const Refunding = Schema.TaggedStruct('Refunding', { receipt: Schema.Finite })
const State = Schema.Union([Charging, Issuing, Refunding])

const Ended = Schema.TaggedStruct('Ended', { outcome: Schema.Literals(['Ticket', 'Declined', 'Expired', 'Cancelled']) })

const Order = Schema.Struct({ order: Schema.String })
// "A failure you expect is a fact too."
const NoAnswer = Schema.TaggedStruct('NoAnswer', {})
const Charge = Machine.write({ tag: 'Charge', input: Order, fact: Schema.Union([Charged, Declined, NoAnswer]) })
const Issue = Machine.write({ tag: 'Issue', input: Order, fact: Issued })
const Refund = Machine.write({
  tag: 'Refund',
  input: Schema.Struct({ order: Schema.String, receipt: Schema.Finite }),
  fact: Schema.Union([Refunded, NoAnswer]),
})
const HoldEnds = Machine.timer('HoldEnds')
const Cancel = Schema.TaggedStruct('Cancel', {})

const ports = Layer.mergeAll(
  Charge.writeLayer(({ order }, key) =>
    Effect.flatMap(Payments, (payments) => payments.charge(order, key)).pipe(
      Effect.catchTag('NoAnswer', () => Effect.succeed(NoAnswer.make({}))),
    )
  ),
  Issue.writeLayer(({ order }) => Effect.flatMap(Shop, (shop) => Effect.as(shop.issue(order), Issued.make({})))),
  Refund.writeLayer(({ order, receipt }, key) =>
    Effect.flatMap(Payments, (payments) => payments.refund(order, receipt, key)).pipe(
      Effect.catchTag('NoAnswer', () => Effect.succeed(NoAnswer.make({}))),
    )
  ),
)

const ended = (outcome: typeof Ended.Type['outcome']) => Machine.done(Ended.make({ outcome }))

export const readmeSale = (
  { order: { hold_ends, id: order }, version }: { readonly order: Placed; readonly version: number },
) => {
  /** Goes on in a state with the work that state needs. */
  const on = (state: typeof State.Type) =>
    Match.value(state).pipe(
      // "A payment and its deadline race by being returned together, and the first to answer wins."
      Match.tag('Charging', () =>
        Machine.next({ state, commands: [Charge.make({ order }), HoldEnds.make({ at: hold_ends })] })),
      Match.tag('Issuing', () =>
        Machine.next({ state, commands: [Issue.make({ order })] })),
      Match.tag('Refunding', ({ receipt }) => Machine.next({ state, commands: [Refund.make({ order, receipt })] })),
      Match.exhaustive,
    )
  return Machine.run({
    id: `sale/${order}`,
    // "Raise `version` when `state`, `outcome` or `ports` change shape."
    version,
    state: State,
    outcome: Ended,
    ports: [Charge, Issue, Refund, HoldEnds],
    // "Facts from outside, such as a cancellation, come in through `events`, a `Stream`."
    events: Stream.fromEffect(Effect.as(Effect.flatMap(Shop, (shop) => shop.nextNotice(order)), Cancel.make({}))),
    start: on(Charging.make({})),
    decide: (state, fact) =>
      Match.value(fact).pipe(
        Match.tag('Charged', ({ receipt }) => on(Issuing.make({ receipt }))),
        Match.tag('Declined', () => ended('Declined')),
        Match.tag('NoAnswer', () => on(state)),
        Match.tag('HoldEnds', () => ended('Expired')),
        Match.tag('Cancel', () =>
          Match.value(state).pipe(
            Match.tag('Charging', () => ended('Cancelled')),
            Match.tag('Issuing', ({ receipt }) => on(Refunding.make({ receipt }))),
            Match.tag('Refunding', () => on(state)),
            Match.exhaustive,
          )),
        Match.tag('Issued', () => ended('Ticket')),
        Match.tag('Refunded', () => ended('Cancelled')),
        Match.exhaustive,
      ),
  }).pipe(Effect.provide(ports))
}
