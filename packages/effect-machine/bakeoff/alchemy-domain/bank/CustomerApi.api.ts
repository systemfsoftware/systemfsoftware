import * as Domain from '@alchemy.run/domain'
import { Bank } from './Bank.model.ts'

export class CustomerApi extends Domain.Api('CustomerApi', {
  model: Bank,
  commands: [
    'RegisterCustomer',
    'DepositMoney',
    'WithdrawMoney',
    'CloseAccount',
    'RequestTransfer',
  ],
  views: [],
  streams: [],
}) {}
