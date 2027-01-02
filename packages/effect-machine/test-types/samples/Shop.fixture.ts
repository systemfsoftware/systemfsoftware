import { Domain, Lifecycle, Process } from '@systemfsoftware/effect-machine'
import * as Duration from 'effect/Duration'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

const Cents = Schema.Int.check(Schema.isGreaterThan(0))

const Unpaid = Lifecycle.state(Schema.TaggedStruct('Unpaid', {}))
const Paid = Lifecycle.state(Schema.TaggedStruct('Paid', { cents: Cents }))
export const Pay = Schema.TaggedStruct('Pay', { cents: Cents })
export const Refund = Schema.TaggedStruct('Refund', {})
export class WasPaid extends Schema.TaggedClass<WasPaid, { readonly brand: unique symbol }>()('WasPaid', {
  cents: Cents,
}) {}
export class WasRefunded
  extends Schema.TaggedClass<WasRefunded, { readonly brand: unique symbol }>()('WasRefunded', {})
{}
export class AlreadyPaid
  extends Schema.TaggedError<AlreadyPaid, { readonly brand: unique symbol }>()('AlreadyPaid', {})
{}
export class NotPaid extends Schema.TaggedError<NotPaid, { readonly brand: unique symbol }>()('NotPaid', {}) {}

export const invoice = Lifecycle.make({
  name: 'Invoice',
  states: [Unpaid, Paid],
  moves: { Unpaid: { Pay: [Paid] }, Paid: { Refund: [Unpaid] } },
  initial: Unpaid,
  key: () => 'only',
  commands: [Pay, Refund],
  events: [WasPaid, WasRefunded],
  errors: { Pay: [AlreadyPaid], Refund: [NotPaid] },
}).cells({
  Unpaid: { Pay: (_, { cents }) => Paid.enter({ cents }, [WasPaid.make({ cents })]), Refund: () => NotPaid.make({}) },
  Paid: { Pay: () => AlreadyPaid.make({}), Refund: () => Unpaid.enter({}, [WasRefunded.make({})]) },
})

export const Pack = Schema.TaggedStruct('Pack', { cents: Cents })
const Packed = Process.stage(Schema.TaggedStruct('Packed', { cents: Cents }))
export class WasPacked extends Schema.TaggedClass<WasPacked, { readonly brand: unique symbol }>()('WasPacked', {}) {}
export class TooHeavy extends Schema.TaggedError<TooHeavy, { readonly brand: unique symbol }>()('TooHeavy', {}) {}

export const pack = Process.make({
  name: 'Pack',
  command: Pack,
  stages: [Packed],
  events: [WasPacked],
  errors: [TooHeavy],
})
  .steps({ Packed: ({ cents }) => cents > 1000 ? Result.fail(TooHeavy.make({})) : Result.succeed({ cents }) })
  .emits(() => [WasPacked.make({})])
  .gather({})

export const shop = Domain.make({ name: 'Shop', asks: [Pay, Pack, Refund], parts: [invoice, pack] })

export const sales = shop.when(({ send }) => ({
  WasPaid: ({ cents }) => [
    send({
      command: Pack.make({ cents }),
      refused: { TooHeavy: () => [send({ command: Refund.make({}), refused: { NotPaid: () => [] } })] },
    }),
  ],
  WasPacked: Domain.publish,
  WasRefunded: Domain.publish,
}))

export const Remind = Schema.TaggedStruct('Remind', {})
const Reminded = Process.stage(Schema.TaggedStruct('Reminded', {}))
export class WasReminded
  extends Schema.TaggedClass<WasReminded, { readonly brand: unique symbol }>()('WasReminded', {})
{}

export const remind = Process.make({
  name: 'Remind',
  command: Remind,
  stages: [Reminded],
  events: [WasReminded],
  errors: [],
})
  .steps({ Reminded: () => Result.succeed({}) })
  .emits(() => [WasReminded.make({})])
  .gather({})

export const mail = Domain.make({ name: 'Mail', asks: [Remind], parts: [remind] }).when(() => ({
  WasReminded: Domain.publish,
}))

export const company = Domain.make({ name: 'Company', asks: [Pay, Pack, Refund, Remind], parts: [sales, mail] })
export const joined = company.when(({ send }) => ({
  WasPacked: () => [send({ command: Remind.make({}), after: Duration.hours(24) })],
  WasRefunded: () => [],
  WasReminded: Domain.publish,
}))

const Taken = Process.stage(Schema.TaggedStruct('Taken', { cents: Cents }))
const takeCash = Process.make({ name: 'TakeCash', command: Pay, stages: [Taken], events: [WasPaid], errors: [] })
  .steps({ Taken: ({ cents }) => Result.succeed({ cents }) })
  .emits(({ cents }) => [WasPaid.make({ cents })])
  .gather({})
export const kiosk = Domain.make({ name: 'Kiosk', asks: [Pay], parts: [takeCash] })

export const payOrPack = Schema.Union([Pay, Pack]).make(Pay.make({ cents: 1 }))
