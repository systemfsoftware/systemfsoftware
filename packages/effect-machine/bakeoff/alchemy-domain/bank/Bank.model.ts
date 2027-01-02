import * as Domain from '@alchemy.run/domain'
import * as Layer from 'effect/Layer'
import { Account } from './Account/Account.aggregate.ts'
import { mainAccountId } from './Account/Account.id.ts'
import { Customer } from './Customer/Customer.aggregate.ts'
import { MainAccountProvisioning, MainAccountProvisioningLive } from './Customer/MainAccountProvisioning.policy.ts'
import { Registration } from './Customer/Registration.decision.ts'
import { UsernameClaim } from './Customer/UsernameClaim.aggregate.ts'
import { Settlement } from './Settlement/Settlement.aggregate.ts'
import { SettlementRefund, SettlementRefundLive } from './Settlement/SettlementRefund.policy.ts'
import { ExecuteTransfer, ExecuteTransferLive } from './Transfer/ExecuteTransfer.saga.ts'
import { APPROVAL_THRESHOLD } from './Transfer/RequestTransfer.command.ts'
import { Transfer } from './Transfer/Transfer.aggregate.ts'
import { TransferApprovalDeadline, TransferApprovalDeadlineLive } from './Transfer/TransferApprovalDeadline.policy.ts'
import { TransferExecution, TransferExecutionLive } from './Transfer/TransferExecution.policy.ts'

const sum = (amounts: ReadonlyArray<number>) => amounts.reduce((total, amount) => total + amount, 0)

export class Bank extends Domain.Model('Bank', {
  aggregates: [Customer, UsernameClaim, Account, Transfer, Settlement],
  decisions: [Registration],
  policies: [
    MainAccountProvisioning,
    TransferExecution,
    TransferApprovalDeadline,
    SettlementRefund,
  ],
  sagas: [ExecuteTransfer],
  relations: {
    AClaimedNameBelongsToItsCustomer: Domain.Relation({
      over: { customer: Customer, claim: UsernameClaim },
      holds: ({ customer, claim }) =>
        claim.state._tag !== 'Claimed' ||
        claim.state.customerId !== customer.id ||
        (customer.state._tag === 'Registered' && customer.state.username === claim.id),
    }),
    ARegisteredCustomerHoldsTheirName: Domain.Relation({
      over: { customer: Customer, claim: UsernameClaim },
      holds: ({ customer, claim }) =>
        customer.state._tag !== 'Registered' ||
        customer.state.username !== claim.id ||
        (claim.state._tag === 'Claimed' && claim.state.customerId === customer.id),
    }),
  },
  invariants: {
    TransfersLoseNoMoney: (bank) => {
      const events = bank.Account.flatMap((account) => account.events)
      return bank.Transfer.every((transfer) => {
        const taken = events.flatMap((event) =>
          event._tag === 'TransferDebited' && event.transferId === transfer.id ? [event.amount] : []
        )
        const given = events.flatMap((event) =>
          (event._tag === 'TransferCredited' ||
              event._tag === 'TransferRefunded' ||
              event._tag === 'RefundStranded') && event.transferId === transfer.id
            ? [event.amount]
            : []
        )
        return taken.length <= 1 && given.length === taken.length && sum(taken) === sum(given)
      })
    },
    MoneyGoesWhereAsked: (bank) =>
      bank.Transfer.every((transfer) => {
        const asked = transfer.events.find((event) => event._tag === 'TransferRequested')
        return bank.Account.every((account) =>
          account.events.every((event) => {
            switch (event._tag) {
              case 'TransferDebited':
              case 'TransferRefunded':
              case 'RefundStranded':
                return event.transferId !== transfer.id ||
                  (asked !== undefined && account.id === asked.from && event.amount === asked.amount)
              case 'TransferCredited':
                return event.transferId !== transfer.id ||
                  (asked !== undefined && account.id === asked.to && event.amount === asked.amount)
              default:
                return true
            }
          })
        )
      }),
    ACompletedTransferWasCredited: (bank) =>
      bank.Transfer.every((transfer) =>
        transfer.state._tag !== 'Completed' ||
        bank.Account.some((account) =>
          account.events.some((event) => event._tag === 'TransferCredited' && event.transferId === transfer.id)
        )
      ),
    NoTransferLeftPending: (bank) => bank.Transfer.every((transfer) => transfer.state._tag !== 'Pending'),
    LargeTransfersAreApproved: (bank) => {
      const approved = bank.Transfer.filter((transfer) =>
        transfer.events.some((event) => event._tag === 'TransferApproved')
      ).map((transfer) => String(transfer.id))
      return bank.Account.flatMap((account) => account.events).every(
        (event) =>
          event._tag !== 'TransferDebited' ||
          event.amount < APPROVAL_THRESHOLD ||
          approved.includes(String(event.transferId)),
      )
    },
    AFailedTransferMovedNoMoney: (bank) => {
      const failed = bank.Transfer.filter((transfer) => transfer.state._tag === 'Failed').map(
        (transfer) => String(transfer.id),
      )
      return bank.Account.flatMap((account) => account.events).every(
        (event) => event._tag !== 'TransferCredited' || !failed.includes(String(event.transferId)),
      )
    },
    RegisteredCustomersHaveAnAccount: (bank) =>
      bank.Customer.every(
        (customer) =>
          customer.state._tag !== 'Registered' ||
          bank.Account.some(
            (account) => account.id === mainAccountId(customer.id) && account.state._tag !== 'Unopened',
          ),
      ),
    LateSettlementsAreReturned: (bank) =>
      bank.Settlement.every((settlement) => {
        const late = bank.Account.flatMap((account) => account.events).flatMap((event) =>
          event._tag === 'SettlementOnClosedAccount' && event.settlementId === String(settlement.id)
            ? [event.amount]
            : []
        )
        return settlement.events.length === late.length &&
          sum(settlement.events.map((event) => event.amount)) === sum(late)
      }) &&
      bank.Account.flatMap((account) => account.events).every(
        (event) =>
          event._tag !== 'SettlementOnClosedAccount' ||
          bank.Settlement.some((settlement) => String(settlement.id) === event.settlementId),
      ),
  },
  eventually: {
    EveryTransferEnds: (bank) =>
      bank.Transfer.every(
        (transfer) => transfer.state._tag === 'Completed' || transfer.state._tag === 'Failed',
      ),
  },
}) {}

export const BankHandlers = Layer.mergeAll(
  MainAccountProvisioningLive,
  TransferExecutionLive,
  ExecuteTransferLive,
  TransferApprovalDeadlineLive,
  SettlementRefundLive,
)
