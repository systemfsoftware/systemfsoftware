import { Machine } from '@systemfsoftware/effect-machine'
import { Effect, Layer, Match, Schedule, Schema, Stream } from 'effect'
import { Charged, Declined, Payments, Refunded } from './payments.ts'
import { Issued, type Placed, Shop, TooLate } from './shop.ts'

// The same sale by someone who knows the traps. The regions mark the code that is there only for them.

/** Why the buyer no longer gets a ticket, once that is known. */
const Unwanted = Schema.Literals(['Expired', 'Cancelled'])

const Charging = Schema.TaggedStruct('Charging', {})
/** The hold ran out or the buyer gave up, and it is not known yet whether the money was taken. */
const Settling = Schema.TaggedStruct('Settling', { because: Unwanted })
const Issuing = Schema.TaggedStruct('Issuing', { receipt: Schema.Finite })
const Refunding = Schema.TaggedStruct('Refunding', { receipt: Schema.Finite, because: Unwanted })
const State = Schema.Union([Charging, Settling, Issuing, Refunding])

const Ended = Schema.TaggedStruct('Ended', { outcome: Schema.Literals(['Ticket', 'Declined', 'Expired', 'Cancelled']) })

const Order = Schema.Struct({ order: Schema.String })
const Charge = Machine.write({ tag: 'Charge', input: Order, fact: Schema.Union([Charged, Declined]) })
const Issue = Machine.write({ tag: 'Issue', input: Order, fact: Schema.Union([Issued, TooLate]) })
const Refund = Machine.write({
  tag: 'Refund',
  input: Schema.Struct({ order: Schema.String, receipt: Schema.Finite }),
  fact: Refunded,
})
const HoldEnds = Machine.timer('HoldEnds')
const Cancel = Schema.TaggedStruct('Cancel', {})

// #region an unanswered request is repeated with the same key
const AGAIN = Schedule.spaced('100 millis')
// #endregion

const ports = Layer.mergeAll(
  Charge.writeLayer(({ order }, key) =>
    Effect.flatMap(Payments, (payments) => Effect.orDie(Effect.retry(payments.charge(order, key), AGAIN)))
  ),
  Issue.writeLayer(({ order }) => Effect.flatMap(Shop, (shop) => shop.issueUnlessCancelled(order))),
  Refund.writeLayer(({ order, receipt }, key) =>
    Effect.flatMap(Payments, (payments) => Effect.orDie(Effect.retry(payments.refund(order, receipt, key), AGAIN)))
  ),
)

const ended = (outcome: typeof Ended.Type['outcome']) => Machine.done(Ended.make({ outcome }))

export const carefulSale = ({ hold_ends, id: order, version }: Placed) => {
  const charge = Charge.make({ order })
  /** Goes on in a state with the work that state needs. */
  const on = (state: typeof State.Type) =>
    Match.value(state).pipe(
      Match.tag('Charging', () => Machine.next({ state, commands: [charge, HoldEnds.make({ at: hold_ends })] })),
      // #region a charge in flight is kept running until its answer is known
      Match.tag('Settling', () => Machine.next({ state, commands: [charge] })),
      // #endregion
      Match.tag('Issuing', () => Machine.next({ state, commands: [Issue.make({ order })] })),
      Match.tag('Refunding', ({ receipt }) => Machine.next({ state, commands: [Refund.make({ order, receipt })] })),
      Match.exhaustive,
    )
  return Machine.run({
    id: `sale/${order}`,
    // #region an order stays on the version that started it
    version,
    // #endregion
    state: State,
    outcome: Ended,
    ports: [Charge, Issue, Refund, HoldEnds],
    // A notice lost in a crash does no harm: the ticket is not issued once a cancellation is recorded.
    events: Stream.fromEffect(Effect.as(Effect.flatMap(Shop, (shop) => shop.nextNotice(order)), Cancel.make({}))),
    start: on(Charging.make({})),
    decide: (state, fact) =>
      Match.value(state).pipe(
        Match.tag('Charging', () =>
          Match.value(fact).pipe(
            Match.tag('Charged', ({ receipt }) => on(Issuing.make({ receipt }))),
            Match.tag('Declined', () => ended('Declined')),
            Match.tag('HoldEnds', () => on(Settling.make({ because: 'Expired' }))),
            Match.tag('Cancel', () => on(Settling.make({ because: 'Cancelled' }))),
            Match.tags({ Issued: () => on(state), TooLate: () => on(state), Refunded: () => on(state) }),
            Match.exhaustive,
          )),
        // #region a charge that settles after the buyer is gone is refunded
        Match.tag('Settling', ({ because }) =>
          Match.value(fact).pipe(
            Match.tag('Charged', ({ receipt }) => on(Refunding.make({ receipt, because }))),
            Match.tag('Declined', () => ended(because)),
            Match.tags({
              HoldEnds: () => on(state),
              Cancel: () => on(state),
              Issued: () => on(state),
              TooLate: () => on(state),
              Refunded: () => on(state),
            }),
            Match.exhaustive,
          )),
        // #endregion
        Match.tag('Issuing', ({ receipt }) =>
          Match.value(fact).pipe(
            Match.tag('Issued', () => ended('Ticket')),
            Match.tag('TooLate', () => on(Refunding.make({ receipt, because: 'Cancelled' }))),
            // The cancellation and the ticket meet in one database statement, which answers `TooLate` or `Issued`.
            Match.tags({
              Cancel: () => on(state),
              Charged: () => on(state),
              Declined: () => on(state),
              HoldEnds: () => on(state),
              Refunded: () => on(state),
            }),
            Match.exhaustive,
          )),
        Match.tag('Refunding', ({ because }) =>
          Match.value(fact).pipe(
            Match.tag('Refunded', () => ended(because)),
            Match.tags({
              Cancel: () => on(state),
              Charged: () => on(state),
              Declined: () => on(state),
              HoldEnds: () => on(state),
              Issued: () => on(state),
              TooLate: () => on(state),
            }),
            Match.exhaustive,
          )),
        Match.exhaustive,
      ),
  }).pipe(Effect.provide(ports))
}
