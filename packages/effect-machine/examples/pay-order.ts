import { Machine } from '@systemfsoftware/effect-machine'
import { Duration, Effect, Schema, Stream } from 'effect'

// What it can be doing, and how it can end.
const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late', 'unreadable']) })

// What the payment service can answer.
const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const ChargeAnswer = Schema.Union([Charged, Declined])

class Payments extends Machine.Service<Payments, {
  readonly charge: (order: string) => Effect.Effect<typeof ChargeAnswer.Type, never>
}>()('@systemfsoftware/effect-machine/examples/Payments') {}

const ChargingLive = Payments.layer({
  charge: (order) => Effect.succeed(Charged.make({ receipt: `receipt-${order}` })),
})

const payOrderMachine = Machine.make({
  outcomes: [Paid, Unpaid],
  start: ({ order }: { readonly order: string }) => Charging.make({ order }),
  states: {
    Charging: Machine.work(Charging, {
      run: ({ order }) => Payments.use((payments) => payments.charge(order)),
      answer: ChargeAnswer,
      within: () => Duration.seconds(60),
      on: {
        Charged: (_state, { receipt }) => Paid.make({ receipt }),
        Declined: () => Unpaid.make({ reason: 'declined' }),
        Undecodable: () => Unpaid.make({ reason: 'unreadable' }),
        TimedOut: () => Unpaid.make({ reason: 'late' }),
      },
    }),
  },
})

export const payOrder = (order: string) =>
  Machine.run(payOrderMachine, {
    input: { order },
    signals: Stream.empty,
    layer: ChargingLive,
  })
