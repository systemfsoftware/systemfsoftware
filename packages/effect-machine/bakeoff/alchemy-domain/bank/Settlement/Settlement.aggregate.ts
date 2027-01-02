import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import { Amount, Cents } from '../Money.ts'

export const SettlementId = Schema.String.pipe(Schema.brand('SettlementId'))

export class SettlementReturned extends Domain.Event('SettlementReturned', {
  amount: Cents,
  refundId: Schema.String,
}) {}

export class ReturnSettlement extends Domain.Command('ReturnSettlement', {
  input: { settlementId: SettlementId, amount: Amount, refundId: Schema.String },
  events: [SettlementReturned],
}) {}

export class Settlement extends Domain.Aggregate('Settlement', {
  id: SettlementId,
  state: Schema.Union([
    Schema.TaggedStruct('Open', {}),
    Schema.TaggedStruct('Returned', { amount: Cents }),
  ]),
  initial: { _tag: 'Open' },
  commands: [ReturnSettlement],
  keyOf: (command) => command.settlementId,
  transitions: {
    TheRefundIsRecorded: ({ command, events }) =>
      events.some((event) => event.refundId === command.refundId && event.amount === command.amount),
  },
  decide: {
    ReturnSettlement: (_, cmd) => [
      new SettlementReturned({ amount: cmd.amount, refundId: cmd.refundId }),
    ],
  },
  evolve: {
    SettlementReturned: (_, e) => ({ _tag: 'Returned' as const, amount: e.amount }),
  },
}) {}
