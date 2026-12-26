import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Data, Duration, Effect, Match, Result, Schema, Stream } from 'effect'

// What it can be doing, and how it can end.
const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late', 'unreadable']) })

// What the payment service can answer.
const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const ChargeAnswer = Schema.Union([Charged, Declined])

type ChargeDecision = Data.TaggedEnum<{ ChargeAccepted: { readonly receipt: string }; ChargeRefused: {} }>
const { ChargeAccepted, ChargeRefused } = Data.taggedEnum<ChargeDecision>()

const chargeDecision = Workflow.make<typeof ChargeAnswer.Type, ChargeDecision>({
  name: 'payments.charge',
  decide: (answer) =>
    Result.succeed(
      Match.valueTags(answer, {
        Charged: ({ receipt }) => ChargeAccepted({ receipt }),
        Declined: () => ChargeRefused(),
      }),
    ),
})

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
      run: ({ order }) => Payments.calls.charge(order),
      answer: ChargeAnswer,
      within: () => Duration.seconds(60),
      decide: {
        workflow: chargeDecision,
        command: (_state, answer) => answer,
      },
      on: {
        ChargeAccepted: (_state, decision) => Paid.make({ receipt: decision.receipt }),
        ChargeRefused: () => Unpaid.make({ reason: 'declined' }),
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
