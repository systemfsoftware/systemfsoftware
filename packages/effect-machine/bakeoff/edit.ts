export interface Edit {
  readonly file: string
  readonly find: string
  readonly put: string
}

export interface CannotBeWritten {
  readonly because: string
}

export interface Plant {
  readonly id: string
  readonly ours: ReadonlyArray<Edit> | CannotBeWritten
  readonly domain: ReadonlyArray<Edit> | CannotBeWritten
}

const into = (file: string) => (find: string, put: string): Edit => ({ file, find, put })

export const ours = {
  bank: into('effect-machine/bank.ts'),
  order: into('effect-machine/order.ts'),
  orderSchema: into('effect-machine/order.schema.ts'),
}

export const domain = {
  account: into('bank/Account/Account.aggregate.ts'),
  customer: into('bank/Customer/Customer.aggregate.ts'),
  deadline: into('bank/Transfer/TransferApprovalDeadline.policy.ts'),
  mainAccount: into('bank/Customer/MainAccountProvisioning.policy.ts'),
  model: into('bank/Bank.model.ts'),
  orders: into('order-taking/Order.aggregate.ts'),
  registration: into('bank/Customer/Registration.decision.ts'),
  saga: into('bank/Transfer/ExecuteTransfer.saga.ts'),
  settlement: into('bank/Settlement/SettlementRefund.policy.ts'),
  transfer: into('bank/Transfer/Transfer.aggregate.ts'),
  values: into('order-taking/Order.values.ts'),
}
