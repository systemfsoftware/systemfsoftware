import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import { Account } from '../Account/Account.aggregate.ts'
import { SettlementOnClosedAccount } from '../Account/RecordSettlement.command.ts'
import { Payments } from './Payments.external.ts'
import { ReturnSettlement, Settlement, SettlementId } from './Settlement.aggregate.ts'

export class SettlementRefund extends Domain.Policy('SettlementRefund', {
  from: Account,
  on: [SettlementOnClosedAccount],
}) {}

export const SettlementRefundLive = SettlementRefund.toLayer(
  Effect.gen(function*() {
    const payments = yield* Payments
    const settlements = yield* Settlement
    return Effect.fn(function*({ event }) {
      const { refundId } = yield* payments.refund({ settlementId: event.settlementId, amount: event.amount })
      yield* settlements.send(
        new ReturnSettlement({
          settlementId: SettlementId.make(event.settlementId),
          amount: event.amount,
          refundId,
        }),
      )
    })
  }),
)
