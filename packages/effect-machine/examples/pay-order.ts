import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { Duration, Effect, Match, Result, Schema, Stream } from 'effect'

// What it can be doing, and how it can end.
const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
const Unpaid = Schema.TaggedStruct('Unpaid', { reason: Schema.Literals(['declined', 'late', 'unreadable']) })

// What the payment service can answer.
const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
const Declined = Schema.TaggedStruct('Declined', {})
const ChargeAnswer = Schema.Union([Charged, Declined])

const ChargeDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/examples/ChargeDecision')
type ChargeDecisionTypeId = typeof ChargeDecisionTypeId

class ChargeAccepted extends Schema.TaggedClass<ChargeAccepted, { readonly brand: unique symbol }>()('ChargeAccepted', {
  receipt: Schema.String,
}) {
  readonly [ChargeDecisionTypeId] = ChargeDecisionTypeId
}

class ChargeRefused
  extends Schema.TaggedClass<ChargeRefused, { readonly brand: unique symbol }>()('ChargeRefused', {})
{
  readonly [ChargeDecisionTypeId] = ChargeDecisionTypeId
}

const ChargeDecision = Schema.Union([ChargeAccepted, ChargeRefused])

class JudgeCharge extends Schema.TaggedClass<JudgeCharge, { readonly brand: unique symbol }>()('JudgeCharge', {
  answer: ChargeAnswer,
}) {
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

const chargeDecision = Workflow.make({
  name: 'payments.charge',
  command: JudgeCharge,
  decision: ChargeDecision,
  error: Schema.Never,
  decide: ({ answer }) =>
    Match.value(answer).pipe(
      Match.tag('Charged', ({ receipt }) => Result.succeed(ChargeAccepted.make({ receipt }))),
      Match.tag('Declined', () => Result.succeed(ChargeRefused.make({}))),
      Match.exhaustive,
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
        command: (_state, answer) => JudgeCharge.make({ answer }),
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
