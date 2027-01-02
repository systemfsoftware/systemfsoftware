import { Domain, Lifecycle, Process, Together } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as DateTime from 'effect/DateTime'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as Bank from './bank.schema.ts'

const isAgent = Predicate.isTagged('Agent')

const Unopened = Lifecycle.state(Bank.Unopened)
const Open = Lifecycle.state(Bank.Open)
const Closed = Lifecycle.state(Bank.Closed)
type Open = Lifecycle.Of<typeof Open>

const mayUse = (open: Open, by: Bank.Actor) => isAgent(by) || by.customerId === open.customerId
const paidIn = (open: Open, amount: number) => ({ ...open, balance: open.balance + amount })

const notOpen = () => Bank.NotOpen.make({})
const closedToBusiness = {
  ChangeOwner: notOpen,
  DepositMoney: notOpen,
  WithdrawMoney: notOpen,
  FreezeAccount: notOpen,
  CloseAccount: notOpen,
  DebitTransfer: notOpen,
  CreditTransfer: notOpen,
  RefundTransfer: (_: object, { amount, transferId }: typeof Bank.RefundTransfer.Type) =>
    Lifecycle.stay(Bank.RefundStranded.make({ transferId, amount })),
  RecordSettlement: (_: object, { amount, settlementId }: typeof Bank.RecordSettlement.Type) =>
    Lifecycle.stay(Bank.SettlementOnClosedAccount.make({ settlementId, amount })),
}

export const account = Lifecycle.make({
  name: 'Account',
  key: ({ accountId }) => accountId,
  states: [Unopened, Open, Closed],
  moves: {
    Unopened: { OpenAccount: [Open] },
    Open: {
      ChangeOwner: [Open],
      DepositMoney: [Open],
      WithdrawMoney: [Open],
      FreezeAccount: [Open],
      CloseAccount: [Closed],
      DebitTransfer: [Open],
      CreditTransfer: [Open],
      RefundTransfer: [Open],
      RecordSettlement: [Open],
    },
    Closed: {},
  },
  initial: Unopened,
  commands: [
    Bank.OpenAccount,
    Bank.ChangeOwner,
    Bank.DepositMoney,
    Bank.WithdrawMoney,
    Bank.FreezeAccount,
    Bank.CloseAccount,
    Bank.DebitTransfer,
    Bank.CreditTransfer,
    Bank.RefundTransfer,
    Bank.RecordSettlement,
  ],
  events: [
    Bank.AccountOpened,
    Bank.OwnerChanged,
    Bank.MoneyDeposited,
    Bank.MoneyWithdrawn,
    Bank.AccountFrozen,
    Bank.AccountClosed,
    Bank.TransferDebited,
    Bank.TransferCredited,
    Bank.TransferRefunded,
    Bank.RefundStranded,
    Bank.SettlementReceived,
    Bank.SettlementOnClosedAccount,
  ],
  errors: {
    OpenAccount: [Bank.AlreadyOpen],
    ChangeOwner: [Bank.NotOpen, Bank.NotPermitted],
    DepositMoney: [Bank.NotOpen, Bank.NotOwner],
    WithdrawMoney: [Bank.NotOpen, Bank.NotOwner, Bank.Frozen, Bank.InsufficientFunds, Bank.DailyLimitExceeded],
    FreezeAccount: [Bank.NotOpen, Bank.NotOwner],
    CloseAccount: [Bank.NotOpen, Bank.NotOwner, Bank.BalanceNotZero],
    DebitTransfer: [Bank.NotOpen, Bank.NotOwner, Bank.Frozen, Bank.InsufficientFunds],
    CreditTransfer: [Bank.NotOpen],
  },
}).cells({
  Unopened: {
    ...closedToBusiness,
    OpenAccount: (_, { customerId, owner }) =>
      Open.enter({ customerId, owner, balance: 0, frozen: null, day: '', withdrawn: 0 }, [
        Bank.AccountOpened.make({ customerId, owner }),
      ]),
  },
  Open: {
    OpenAccount: () => Bank.AlreadyOpen.make({}),
    ChangeOwner: (open, { by, customerId }) =>
      isAgent(by)
        ? Open.enter({ ...open, customerId }, [Bank.OwnerChanged.make({ previous: open.customerId, customerId })])
        : Bank.NotPermitted.make({}),
    DepositMoney: (open, { amount, by }) => {
      if (!mayUse(open, by)) return Bank.NotOwner.make({})
      const next = paidIn(open, amount)
      return Open.enter(next, [Bank.MoneyDeposited.make({ amount, balance: next.balance })])
    },
    WithdrawMoney: (open, { amount, by }, { now }) => {
      if (!mayUse(open, by)) return Bank.NotOwner.make({})
      if (open.frozen !== null) return Bank.Frozen.make({ reason: open.frozen })
      if (amount > open.balance) return Bank.InsufficientFunds.make({ balance: open.balance, requested: amount })
      const day = DateTime.formatIsoDateUtc(now)
      const used = open.day === day ? open.withdrawn : 0
      if (used + amount > Bank.DAILY_LIMIT) {
        return Bank.DailyLimitExceeded.make({ remaining: Bank.DAILY_LIMIT - used })
      }
      const balance = open.balance - amount
      return Open.enter({ ...open, balance, day, withdrawn: used + amount }, [
        Bank.MoneyWithdrawn.make({ amount, balance }),
      ])
    },
    FreezeAccount: (open, { by, reason }) => {
      if (!mayUse(open, by)) return Bank.NotOwner.make({})
      return open.frozen === null
        ? Open.enter({ ...open, frozen: reason }, [Bank.AccountFrozen.make({ reason })])
        : Lifecycle.stay()
    },
    CloseAccount: (open, { by }) => {
      if (!mayUse(open, by)) return Bank.NotOwner.make({})
      if (open.balance !== 0) return Bank.BalanceNotZero.make({ balance: open.balance })
      return Closed.enter({}, [Bank.AccountClosed.make({})])
    },
    DebitTransfer: (open, { accountId, amount, requestedBy, to, transferId }) => {
      if (!mayUse(open, requestedBy)) return Bank.NotOwner.make({})
      if (open.frozen !== null) return Bank.Frozen.make({ reason: open.frozen })
      if (amount > open.balance) return Bank.InsufficientFunds.make({ balance: open.balance, requested: amount })
      const balance = open.balance - amount
      return Open.enter({ ...open, balance }, [
        Bank.TransferDebited.make({ transferId, from: accountId, to, amount, balance }),
      ])
    },
    CreditTransfer: (open, { amount, transferId }) => {
      const next = paidIn(open, amount)
      return Open.enter(next, [Bank.TransferCredited.make({ transferId, amount, balance: next.balance })])
    },
    RefundTransfer: (open, { amount, transferId }) => {
      const next = paidIn(open, amount)
      return Open.enter(next, [Bank.TransferRefunded.make({ transferId, amount, balance: next.balance })])
    },
    RecordSettlement: (open, { amount, settlementId }) => {
      const next = paidIn(open, amount)
      return Open.enter(next, [Bank.SettlementReceived.make({ settlementId, amount, balance: next.balance })])
    },
  },
  Closed: { ...closedToBusiness, OpenAccount: () => Bank.AlreadyOpen.make({}) },
})

const New = Lifecycle.state(Bank.New)
const AwaitingApproval = Lifecycle.state(Bank.AwaitingApproval)
const Pending = Lifecycle.state(Bank.Pending)
const Completed = Lifecycle.state(Bank.Completed)
const Failed = Lifecycle.state(Bank.Failed)

const asked = () => Bank.AlreadyRequested.make({})
const notAwaiting = () => Bank.NotAwaitingApproval.make({})
const fail = (reason: string, transferId: string) =>
  Failed.enter({ reason }, [Bank.TransferFailed.make({ transferId, reason })])
const nothing = () => Lifecycle.stay()
const over = {
  RequestTransfer: asked,
  ApproveTransfer: notAwaiting,
  ExpireTransfer: nothing,
  CompleteTransfer: nothing,
  FailTransfer: nothing,
}

export const transfer = Lifecycle.make({
  name: 'Transfer',
  key: ({ transferId }) => transferId,
  states: [New, AwaitingApproval, Pending, Completed, Failed],
  moves: {
    New: { RequestTransfer: [AwaitingApproval, Pending] },
    AwaitingApproval: { ApproveTransfer: [Pending], ExpireTransfer: [Failed] },
    Pending: { CompleteTransfer: [Completed], FailTransfer: [Failed] },
    Completed: {},
    Failed: {},
  },
  initial: New,
  commands: [
    Bank.RequestTransfer,
    Bank.ApproveTransfer,
    Bank.ExpireTransfer,
    Bank.CompleteTransfer,
    Bank.FailTransfer,
  ],
  events: [Bank.ApprovalNeeded, Bank.TransferCleared, Bank.TransferCompleted, Bank.TransferFailed],
  errors: {
    RequestTransfer: [Bank.AlreadyRequested, Bank.SameAccount],
    ApproveTransfer: [Bank.NotPermitted, Bank.NotAwaitingApproval],
  },
}).guards({
  ApproveTransfer: ({ by }) => isAgent(by) ? undefined : Bank.NotPermitted.make({}),
}).cells({
  New: {
    ...over,
    RequestTransfer: (_, { amount, by, from, to, transferId }) => {
      if (from === to) return Bank.SameAccount.make({})
      const details = { transferId, from, to, amount, requestedBy: by }
      return amount >= Bank.APPROVAL_FROM
        ? AwaitingApproval.enter(details, [Bank.ApprovalNeeded.make(details)])
        : Pending.enter(details, [Bank.TransferCleared.make(details)])
    },
  },
  AwaitingApproval: {
    ...over,
    ApproveTransfer: ({ amount, from, requestedBy, to, transferId }) => {
      const details = { transferId, from, to, amount, requestedBy }
      return Pending.enter(details, [Bank.TransferCleared.make(details)])
    },
    ExpireTransfer: (_, { transferId }) => fail('not approved in time', transferId),
  },
  Pending: {
    ...over,
    CompleteTransfer: (_, { transferId }) => Completed.enter({}, [Bank.TransferCompleted.make({ transferId })]),
    FailTransfer: (_, { reason, transferId }) => fail(reason, transferId),
  },
  Completed: over,
  Failed: over,
})

const Unknown = Lifecycle.state(Bank.Unknown)
const Registered = Lifecycle.state(Bank.Registered)
const Free = Lifecycle.state(Bank.Free)
const Claimed = Lifecycle.state(Bank.Claimed)

export const customer = Lifecycle.make({
  name: 'Customer',
  key: ({ customerId }) => customerId,
  states: [Unknown, Registered],
  moves: { Unknown: { EnterCustomer: [Registered] }, Registered: {} },
  initial: Unknown,
  commands: [Bank.EnterCustomer],
  events: [Bank.CustomerRegistered],
  errors: { EnterCustomer: [Bank.NotTheCustomer, Bank.AlreadyRegistered] },
}).guards({
  EnterCustomer: ({ by, customerId }) =>
    isAgent(by) || by.customerId === customerId ? undefined : Bank.NotTheCustomer.make({}),
}).cells({
  Unknown: {
    EnterCustomer: (_, { customerId, name, username: wanted }) =>
      Registered.enter({ name, username: wanted }, [
        Bank.CustomerRegistered.make({ customerId, name, username: wanted }),
      ]),
  },
  Registered: { EnterCustomer: () => Bank.AlreadyRegistered.make({}) },
})

export const username = Lifecycle.make({
  name: 'Username',
  key: (claim) => claim.username,
  states: [Free, Claimed],
  moves: { Free: { ClaimUsername: [Claimed] }, Claimed: {} },
  initial: Free,
  commands: [Bank.ClaimUsername],
  events: [Bank.UsernameClaimed],
  errors: { ClaimUsername: [Bank.UsernameTaken] },
}).cells({
  Free: {
    ClaimUsername: (_, { customerId }) => Claimed.enter({ customerId }, [Bank.UsernameClaimed.make({ customerId })]),
  },
  Claimed: { ClaimUsername: () => Bank.UsernameTaken.make({}) },
})

const registration = Together.make({
  name: 'Registration',
  command: Bank.RegisterCustomer,
  of: { customer, username },
}).sends(({ by, customerId, name, username: wanted }) => ({
  customer: Bank.EnterCustomer.make({ customerId, name, username: wanted, by }),
  username: Bank.ClaimUsername.make({ username: wanted, customerId }),
}))

export class Payments extends Context.Service<Payments, {
  readonly refund: (settlement: typeof Bank.ReturnSettlement.Type) => Effect.Effect<typeof Bank.Refunded.Type>
}>()('bakeoff/Payments') {}

export const Returned = Process.stage(Bank.Returned).needs(Bank.Refunded)

const returnSettlement = Process.make({
  name: 'ReturnSettlement',
  command: Bank.ReturnSettlement,
  stages: [Returned],
  events: [Bank.SettlementReturned],
  errors: [],
})
  .steps({
    Returned: ({ amount, settlementId }, { refundId }) => Result.succeed({ settlementId, amount, refundId }),
  })
  .emits(({ amount, refundId, settlementId }) => [Bank.SettlementReturned.make({ settlementId, amount, refundId })])
  .gather({ Returned: (settlement) => Payments.use(({ refund }) => refund(settlement)) })

const mainAccountOf = (customerId: string) => `${customerId} main`

export const bank = Domain.make({
  name: 'Bank',
  asks: [
    Bank.RegisterCustomer,
    Bank.OpenAccount,
    Bank.ChangeOwner,
    Bank.DepositMoney,
    Bank.WithdrawMoney,
    Bank.FreezeAccount,
    Bank.CloseAccount,
    Bank.RecordSettlement,
    Bank.RequestTransfer,
    Bank.ApproveTransfer,
  ],
  parts: [account, transfer, customer, username, registration, returnSettlement],
}).when(({ send }) => {
  const failed = (transferId: string, reason: string) => [
    send({ command: Bank.FailTransfer.make({ transferId, reason }) }),
  ]
  return {
    CustomerRegistered: ({ customerId, name }) => [
      send({
        command: Bank.OpenAccount.make({ accountId: mainAccountOf(customerId), customerId, owner: name }),
        refused: { AlreadyOpen: () => [] },
      }),
    ],
    ApprovalNeeded: ({ transferId }) => [
      send({ command: Bank.ExpireTransfer.make({ transferId }), after: Duration.hours(24) }),
    ],
    TransferCleared: ({ amount, from, requestedBy, to, transferId }) => [
      send({
        command: Bank.DebitTransfer.make({ accountId: from, transferId, to, amount, requestedBy }),
        refused: {
          NotOpen: () => failed(transferId, 'source account not open'),
          NotOwner: () => failed(transferId, 'not your account'),
          Frozen: ({ reason }) => failed(transferId, `source frozen: ${reason}`),
          InsufficientFunds: () => failed(transferId, 'insufficient funds'),
        },
      }),
    ],
    TransferDebited: ({ amount, from, to, transferId }) => [
      send({
        command: Bank.CreditTransfer.make({ accountId: to, transferId, amount }),
        refused: {
          NotOpen: () => [send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })],
        },
      }),
    ],
    TransferCredited: ({ transferId }) => [send({ command: Bank.CompleteTransfer.make({ transferId }) })],
    TransferRefunded: ({ transferId }) => failed(transferId, 'destination account not open'),
    RefundStranded: ({ transferId }) => failed(transferId, 'destination account not open'),
    SettlementOnClosedAccount: ({ amount, settlementId }) => [
      send({ command: Bank.ReturnSettlement.make({ settlementId, amount }) }),
    ],
    UsernameClaimed: Domain.publish,
    AccountOpened: Domain.publish,
    OwnerChanged: Domain.publish,
    MoneyDeposited: Domain.publish,
    MoneyWithdrawn: Domain.publish,
    AccountFrozen: Domain.publish,
    AccountClosed: Domain.publish,
    SettlementReceived: Domain.publish,
    SettlementReturned: Domain.publish,
    TransferCompleted: Domain.publish,
    TransferFailed: Domain.publish,
  }
})
