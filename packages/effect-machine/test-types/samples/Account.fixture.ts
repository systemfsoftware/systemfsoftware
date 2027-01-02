import { Machine } from '@systemfsoftware/effect-machine'
import * as Schema from 'effect/Schema'

const Balance = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Amount = Schema.Int.check(Schema.isGreaterThan(0))

export const Unopened = Machine.state(Schema.TaggedStruct('Unopened', {}))
export const Open = Machine.state(Schema.TaggedStruct('Open', { balance: Balance }))
export const Closed = Machine.state(Schema.TaggedStruct('Closed', {}))

export const OpenAccount = Schema.TaggedStruct('OpenAccount', {})
export const Deposit = Schema.TaggedStruct('Deposit', { amount: Amount })
export const Close = Schema.TaggedStruct('Close', {})

export class Opened extends Schema.TaggedClass<Opened, { readonly brand: unique symbol }>()('Opened', {}) {}
export class Deposited extends Schema.TaggedClass<Deposited, { readonly brand: unique symbol }>()('Deposited', {
  amount: Amount,
}) {}
export class WasClosed extends Schema.TaggedClass<WasClosed, { readonly brand: unique symbol }>()('WasClosed', {}) {}

export class NotOpen extends Schema.TaggedError<NotOpen, { readonly brand: unique symbol }>()('NotOpen', {}) {}
export class AlreadyOpen
  extends Schema.TaggedError<AlreadyOpen, { readonly brand: unique symbol }>()('AlreadyOpen', {})
{}
export class BalanceNotZero
  extends Schema.TaggedError<BalanceNotZero, { readonly brand: unique symbol }>()('BalanceNotZero', {
    balance: Balance,
  })
{}
export class NeverDeclared
  extends Schema.TaggedClass<NeverDeclared, { readonly brand: unique symbol }>()('NeverDeclared', {})
{}
export class Undeclared extends Schema.TaggedError<Undeclared, { readonly brand: unique symbol }>()('Undeclared', {}) {}

export const account = Machine.record({
  name: 'Account',
  states: [Unopened, Open, Closed],
  initial: Unopened,
  key: () => 'only',
  commands: [OpenAccount, Deposit, Close],
  events: [Opened, Deposited, WasClosed],
  errors: { OpenAccount: [AlreadyOpen], Deposit: [NotOpen], Close: [NotOpen, BalanceNotZero] },
})

const notOpen = () => NotOpen.make({})
const alreadyOpen = () => AlreadyOpen.make({})

export const unopened = {
  OpenAccount: Machine.to(Open)(() => Open.enter({ balance: 0 }, [Opened.make({})])),
  Deposit: notOpen,
  Close: notOpen,
}

export const open = {
  OpenAccount: alreadyOpen,
  Deposit: Machine.to(Open)((state: Machine.Of<typeof Open>, { amount }: typeof Deposit.Type) =>
    Open.enter({ balance: state.balance + amount }, [Deposited.make({ amount })])
  ),
  Close: Machine.to(Closed)(({ balance }: Machine.Of<typeof Open>) =>
    balance === 0 ? Closed.enter({}, [WasClosed.make({})]) : BalanceNotZero.make({ balance })
  ),
}

export const openNeverRefusesClose = {
  ...open,
  Close: Machine.to(Closed)(() => Closed.enter({}, [WasClosed.make({})])),
}

export const openNeverRecordsDeposit = {
  ...open,
  Deposit: Machine.to(Open)((state: Machine.Of<typeof Open>, { amount }: typeof Deposit.Type) =>
    Open.enter({ balance: state.balance + amount }, [])
  ),
}

export const closed = { OpenAccount: alreadyOpen, Deposit: notOpen, Close: notOpen }
export const closedWithoutClose = { OpenAccount: alreadyOpen, Deposit: notOpen }

export class Stay extends Schema.TaggedError<Stay, { readonly brand: unique symbol }>()('Stay', {}) {}
export const errorNamedStay = Machine.record({
  name: 'Dog',
  states: [Unopened],
  initial: Unopened,
  key: () => 'only',
  commands: [Close],
  events: [],
  errors: { Close: [Stay] },
}).answers({ Unopened: { Close: () => Stay.make({}) } })
export declare const moment: Machine.Moment
export const told = errorNamedStay.decide(errorNamedStay.initial, Close.make({}), moment)

export const accounts = account.answers({ Unopened: unopened, Open: open, Closed: closed })
export const deposited = accounts.decide(accounts.initial, Deposit.make({ amount: 1 }), moment)
