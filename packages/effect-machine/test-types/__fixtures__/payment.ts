import { type IdempotencyKey, Machine } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import type * as Effect from 'effect/Effect'
import * as Match from 'effect/Match'
import * as Schema from 'effect/Schema'

export const Charging = Schema.TaggedStruct('Charging', { order: Schema.String })
export const Paid = Schema.TaggedStruct('Paid', { receipt: Schema.String })
export const Unpaid = Schema.TaggedStruct('Unpaid', {})

export const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.String })
export const Declined = Schema.TaggedStruct('Declined', {})
export const Late = Schema.TaggedStruct('Deadline', {})
export const Owed = Schema.TaggedStruct('Owed', { cents: Schema.Int })
export const Cancelled = Schema.TaggedStruct('Cancelled', {})

const Order = Schema.Struct({ order: Schema.String })
export const LookUp = Machine.read({ tag: 'LookUp', input: Order, fact: Owed })
export const Answer = Schema.Union([Charged, Declined])
export const Charge = Machine.write({ tag: 'Charge', input: Order, fact: Answer })
export const Deadline = Machine.timer('Deadline')
export const Unlisted = Machine.timer('Unlisted')

/** Only looks orders up, so a read may use it. */
export class Orders extends Machine.ReadOnly<Orders, {
  readonly owed: (order: string) => Effect.Effect<typeof Owed.Type>
}>()('@systemfsoftware/effect-machine/test-types/__fixtures__/payment/Orders') {}

/** Can take money, so a read may not use it. */
export class Payments extends Context.Service<Payments, {
  readonly charge: (order: string, key: IdempotencyKey) => Effect.Effect<typeof Charged.Type | typeof Declined.Type>
}>()('@systemfsoftware/effect-machine/test-types/__fixtures__/payment/Payments') {}

export const charging = Charging.make({ order: 'order-7' })
export const charge = Charge.make({ order: 'order-7' })
export const deadline = Deadline.make({ at: 1000 })
export const unpaid = Machine.done(Unpaid.make({}))

export const payment = {
  id: 'pay/order-7',
  version: 1,
  state: Charging,
  outcome: Schema.Union([Paid, Unpaid]),
  ports: [Charge, Deadline],
  start: Machine.next({ state: charging, commands: [charge, deadline] }),
} as const

export const settle = Match.type<typeof Charged.Type | typeof Declined.Type | typeof Late.Type>().pipe(
  Match.tag('Charged', ({ receipt }) => Machine.done(Paid.make({ receipt }))),
  Match.tag('Declined', 'Deadline', () => unpaid),
  Match.exhaustive,
)
