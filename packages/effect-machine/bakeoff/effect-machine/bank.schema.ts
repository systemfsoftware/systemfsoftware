import * as Schema from 'effect/Schema'

export const DAILY_LIMIT = 100_000
export const APPROVAL_FROM = 10_000

const Id = Schema.NonEmptyString
const Balance = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const Amount = Schema.Int.check(Schema.isGreaterThan(0))

export const Actor = Schema.Union([
  Schema.TaggedStruct('Customer', { customerId: Id }),
  Schema.TaggedStruct('Agent', { agentId: Id }),
])
export type Actor = typeof Actor.Type

export const Unopened = Schema.TaggedStruct('Unopened', {})
export const Open = Schema.TaggedStruct('Open', {
  customerId: Id,
  owner: Schema.String,
  balance: Balance,
  frozen: Schema.NullOr(Schema.String),
  day: Schema.String,
  withdrawn: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: DAILY_LIMIT })),
})
export const Closed = Schema.TaggedStruct('Closed', {})

export const OpenAccount = Schema.TaggedStruct('OpenAccount', { accountId: Id, customerId: Id, owner: Schema.String })
export const ChangeOwner = Schema.TaggedStruct('ChangeOwner', { accountId: Id, customerId: Id, by: Actor })
export const DepositMoney = Schema.TaggedStruct('DepositMoney', { accountId: Id, amount: Amount, by: Actor })
export const WithdrawMoney = Schema.TaggedStruct('WithdrawMoney', { accountId: Id, amount: Amount, by: Actor })
export const FreezeAccount = Schema.TaggedStruct('FreezeAccount', { accountId: Id, reason: Schema.String, by: Actor })
export const CloseAccount = Schema.TaggedStruct('CloseAccount', { accountId: Id, by: Actor })
export const DebitTransfer = Schema.TaggedStruct('DebitTransfer', {
  accountId: Id,
  transferId: Id,
  to: Id,
  amount: Amount,
  requestedBy: Actor,
})
export const CreditTransfer = Schema.TaggedStruct('CreditTransfer', { accountId: Id, transferId: Id, amount: Amount })
export const RefundTransfer = Schema.TaggedStruct('RefundTransfer', { accountId: Id, transferId: Id, amount: Amount })
export const RecordSettlement = Schema.TaggedStruct('RecordSettlement', {
  accountId: Id,
  settlementId: Id,
  amount: Amount,
})

export const AccountOpened = Schema.TaggedStruct('AccountOpened', { customerId: Id, owner: Schema.String })
export const OwnerChanged = Schema.TaggedStruct('OwnerChanged', { previous: Id, customerId: Id })
export const MoneyDeposited = Schema.TaggedStruct('MoneyDeposited', { amount: Amount, balance: Balance })
export const MoneyWithdrawn = Schema.TaggedStruct('MoneyWithdrawn', { amount: Amount, balance: Balance })
export const AccountFrozen = Schema.TaggedStruct('AccountFrozen', { reason: Schema.String })
export const AccountClosed = Schema.TaggedStruct('AccountClosed', {})
export const TransferDebited = Schema.TaggedStruct('TransferDebited', {
  transferId: Id,
  from: Id,
  to: Id,
  amount: Amount,
  balance: Balance,
})
export const TransferCredited = Schema.TaggedStruct('TransferCredited', {
  transferId: Id,
  amount: Amount,
  balance: Balance,
})
export const TransferRefunded = Schema.TaggedStruct('TransferRefunded', {
  transferId: Id,
  amount: Amount,
  balance: Balance,
})
export const RefundStranded = Schema.TaggedStruct('RefundStranded', { transferId: Id, amount: Amount })
export const SettlementReceived = Schema.TaggedStruct('SettlementReceived', {
  settlementId: Id,
  amount: Amount,
  balance: Balance,
})
export const SettlementOnClosedAccount = Schema.TaggedStruct('SettlementOnClosedAccount', {
  settlementId: Id,
  amount: Amount,
})

export const NotOpen = Schema.TaggedStruct('NotOpen', {})
export const AlreadyOpen = Schema.TaggedStruct('AlreadyOpen', {})
export const NotOwner = Schema.TaggedStruct('NotOwner', {})
export const NotPermitted = Schema.TaggedStruct('NotPermitted', {})
export const Frozen = Schema.TaggedStruct('Frozen', { reason: Schema.String })
export const InsufficientFunds = Schema.TaggedStruct('InsufficientFunds', { balance: Balance, requested: Amount })
export const DailyLimitExceeded = Schema.TaggedStruct('DailyLimitExceeded', { remaining: Balance })
export const BalanceNotZero = Schema.TaggedStruct('BalanceNotZero', { balance: Balance })

const Details = { transferId: Id, from: Id, to: Id, amount: Amount, requestedBy: Actor }

export const New = Schema.TaggedStruct('New', {})
export const AwaitingApproval = Schema.TaggedStruct('AwaitingApproval', Details)
export const Pending = Schema.TaggedStruct('Pending', Details)
export const Completed = Schema.TaggedStruct('Completed', {})
export const Failed = Schema.TaggedStruct('Failed', { reason: Schema.String })

export const RequestTransfer = Schema.TaggedStruct('RequestTransfer', {
  transferId: Id,
  from: Id,
  to: Id,
  amount: Amount,
  by: Actor,
})
export const ApproveTransfer = Schema.TaggedStruct('ApproveTransfer', { transferId: Id, by: Actor })
export const ExpireTransfer = Schema.TaggedStruct('ExpireTransfer', { transferId: Id })
export const CompleteTransfer = Schema.TaggedStruct('CompleteTransfer', { transferId: Id })
export const FailTransfer = Schema.TaggedStruct('FailTransfer', { transferId: Id, reason: Schema.String })

export const ApprovalNeeded = Schema.TaggedStruct('ApprovalNeeded', Details)
export const TransferCleared = Schema.TaggedStruct('TransferCleared', Details)
export const TransferCompleted = Schema.TaggedStruct('TransferCompleted', { transferId: Id })
export const TransferFailed = Schema.TaggedStruct('TransferFailed', { transferId: Id, reason: Schema.String })

export const AlreadyRequested = Schema.TaggedStruct('AlreadyRequested', {})
export const SameAccount = Schema.TaggedStruct('SameAccount', {})
export const NotAwaitingApproval = Schema.TaggedStruct('NotAwaitingApproval', {})

export const Unknown = Schema.TaggedStruct('Unknown', {})
export const Registered = Schema.TaggedStruct('Registered', { name: Schema.String, username: Id })
export const Free = Schema.TaggedStruct('Free', {})
export const Claimed = Schema.TaggedStruct('Claimed', { customerId: Id })

export const RegisterCustomer = Schema.TaggedStruct('RegisterCustomer', {
  customerId: Id,
  name: Schema.String,
  username: Id,
  by: Actor,
})
export const EnterCustomer = Schema.TaggedStruct('EnterCustomer', {
  customerId: Id,
  name: Schema.String,
  username: Id,
  by: Actor,
})
export const ClaimUsername = Schema.TaggedStruct('ClaimUsername', { username: Id, customerId: Id })

export const CustomerRegistered = Schema.TaggedStruct('CustomerRegistered', {
  customerId: Id,
  name: Schema.String,
  username: Id,
})
export const UsernameClaimed = Schema.TaggedStruct('UsernameClaimed', { customerId: Id })

export const NotTheCustomer = Schema.TaggedStruct('NotTheCustomer', {})
export const AlreadyRegistered = Schema.TaggedStruct('AlreadyRegistered', {})
export const UsernameTaken = Schema.TaggedStruct('UsernameTaken', {})

export const ReturnSettlement = Schema.TaggedStruct('ReturnSettlement', { settlementId: Id, amount: Amount })
export const Returned = Schema.TaggedStruct('Returned', { settlementId: Id, amount: Amount, refundId: Id })
export const Refunded = Schema.Struct({ refundId: Id })
export const SettlementReturned = Schema.TaggedStruct('SettlementReturned', {
  settlementId: Id,
  amount: Amount,
  refundId: Id,
})
