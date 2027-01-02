import { domain, ours, type Plant } from './edit.ts'

const { bank, order, orderSchema } = ours
const { account, model, orders, registration, saga, transfer, values } = domain

const LACKS =
  `      if (amount > open.balance) return Bank.InsufficientFunds.make({ balance: open.balance, requested: amount })
`
const DAY = `      const day = DateTime.formatIsoDateUtc(now)
`
const LIMIT = `      if (used + amount > Bank.DAILY_LIMIT) {
        return Bank.DailyLimitExceeded.make({ remaining: Bank.DAILY_LIMIT - used })
      }
`
const PAYS = `      const balance = open.balance - amount
      return Open.enter({ ...open, balance }, [`
const THEIR_LACKS = `      if (cmd.amount > o.balance) {
        return yield* new InsufficientFunds({ balance: o.balance, requested: cmd.amount })
      }
`
const THEIR_LIMIT = `      if (used + cmd.amount > DAILY_LIMIT) {
        return yield* new DailyLimitExceeded({ remaining: DAILY_LIMIT - used })
      }
`
const THEIR_CREDIT = `      yield* Activity.make({
        name: 'credit',
        error: DestinationClosed,
        execute: accounts
          .send(new CreditTransfer({ accountId: to, transferId: key, amount }))
          .pipe(Effect.catchTag('NotOpen', () => Effect.fail(new DestinationClosed()))),
      })
`

export const PLANTS: ReadonlyArray<Plant> = [
  { id: 'B01', ours: [bank(`${LACKS}${DAY}`, DAY)], domain: [account(THEIR_LACKS, '')] },
  {
    id: 'B02',
    ours: [bank(`${LACKS}${PAYS}`, `${LACKS.replace('open.balance)', 'open.balance + 1)')}${PAYS}`)],
    domain: [account(
      `      if (cmd.amount > o.balance) {
        return new InsufficientFunds`,
      `      if (cmd.amount > o.balance + 1) {
        return new InsufficientFunds`,
    )],
  },
  {
    id: 'B03',
    ours: [bank('if (used + amount > Bank.DAILY_LIMIT)', 'if (amount > Bank.DAILY_LIMIT)')],
    domain: [account('if (used + cmd.amount > DAILY_LIMIT)', 'if (cmd.amount > DAILY_LIMIT)')],
  },
  {
    id: 'B04',
    ours: [bank('withdrawn: used + amount }', 'withdrawn: amount }')],
    domain: [account(
      'const withdrawn = (o.today.day === day ? o.today.withdrawn : 0) + e.amount',
      'const withdrawn = e.amount',
    )],
  },
  {
    id: 'B05',
    ours: [bank(
      `RecordSettlement: Machine.to(Open)((open, { amount, settlementId }) => {
      const next = paidIn(open, amount)`,
      `RecordSettlement: Machine.to(Open)((open, { amount, settlementId }) => {
      const next = paidIn(open, -amount)`,
    )],
    domain: [account(
      `            settlementId: cmd.settlementId,
            amount: cmd.amount,
            balanceAfter: account.balance + cmd.amount,`,
      `            settlementId: cmd.settlementId,
            amount: cmd.amount,
            balanceAfter: account.balance - cmd.amount,`,
    )],
  },
  {
    id: 'B06',
    ours: [bank('      if (!mayUse(open, requestedBy)) return Bank.NotOwner.make({})\n', '')],
    domain: [account(
      'const o = openFor(account, cmd.requestedBy)',
      'const o = account._tag === "Open" ? account : new NotOpen()',
    )],
  },
  {
    id: 'B07',
    ours: [bank(
      `ChangeOwner: Machine.to(Open)((open, { by, customerId }) =>
      isAgent(by)`,
      `ChangeOwner: Machine.to(Open)((open, { by, customerId }) =>
      mayUse(open, by)`,
    )],
    domain: [account(
      `if (actor._tag !== 'Agent') return yield* new NotPermitted()`,
      `if (actor._tag !== 'Agent' && !(actor._tag === 'Customer' && actor.customerId === account.customerId)) {
        return yield* new NotPermitted()
      }`,
    )],
  },
  {
    id: 'B08',
    ours: [bank(
      `      if (!mayUse(open, requestedBy)) return Bank.NotOwner.make({})
      if (open.frozen !== null) return Bank.Frozen.make({ reason: open.frozen })
`,
      `      if (!mayUse(open, requestedBy)) return Bank.NotOwner.make({})
`,
    )],
    domain: [account('      if (o.frozen !== null) return new Frozen({ reason: o.frozen })\n', '')],
  },
  {
    id: 'B09',
    ours: [bank(
      'Closed: { ...closedToBusiness, OpenAccount: () => Bank.AlreadyOpen.make({}) },',
      `Closed: {
    ...closedToBusiness,
    OpenAccount: Machine.to(Open)((_, { customerId, owner }) =>
      Open.enter({ customerId, owner, balance: 0, frozen: null, day: '', withdrawn: 0 }, [
        Bank.AccountOpened.make({ customerId, owner }),
      ])
    ),
  },`,
    )],
    domain: [account(
      `account._tag !== 'Unopened'
        ? new AlreadyOpen()`,
      `account._tag === 'Open'
        ? new AlreadyOpen()`,
    )],
  },
  {
    id: 'B10',
    ours: [bank('if (open.balance !== 0)', 'if (open.balance < 0)')],
    domain: [account('if (o.balance !== 0)', 'if (o.balance < 0)')],
  },
  {
    id: 'B11',
    ours: [bank(
      `  Unopened: {
    ...closedToBusiness,`,
      `  Unopened: {
    ...closedToBusiness,
    CreditTransfer: (_, { amount, transferId }) =>
      Machine.stay(Bank.TransferCredited.make({ transferId, amount, balance: 0 })),`,
    )],
    domain: [
      account(
        `CreditTransfer: (account, cmd) =>
      account._tag !== 'Open'`,
        `CreditTransfer: (account, cmd) =>
      account._tag === 'Closed'`,
      ),
      account(
        `new TransferCredited({
            transferId: cmd.transferId,
            amount: cmd.amount,
            balanceAfter: account.balance + cmd.amount,`,
        `new TransferCredited({
            transferId: cmd.transferId,
            amount: cmd.amount,
            balanceAfter: (account._tag === 'Open' ? account.balance : 0) + cmd.amount,`,
      ),
    ],
  },
  {
    id: 'B12',
    ours: [bank(
      'Open.enter({ ...open, balance, day, withdrawn',
      'Open.enter({ ...open, balance: balance + 1, day, withdrawn',
    )],
    domain: [account(
      'balance: e.balanceAfter, today: { day, withdrawn }',
      'balance: e.balanceAfter + 1, today: { day, withdrawn }',
    )],
  },
  { id: 'B13', ours: [bank(LIMIT, '')], domain: [account(THEIR_LIMIT, '')] },
  {
    id: 'B14',
    ours: [bank(
      `SettlementOnClosedAccount: ({ amount, settlementId }) => [
      send({ command: Bank.ReturnSettlement.make({ settlementId, amount }) }),
    ],`,
      'SettlementOnClosedAccount: Domain.publish,',
    )],
    domain: [model('    TransferApprovalDeadline,\n    SettlementRefund,\n', '    TransferApprovalDeadline,\n')],
  },
  {
    id: 'B15',
    ours: [
      {
        file: 'effect-machine/bank.schema.ts',
        find: 'export const AccountOpened =',
        put: `export const UnfreezeAccount = Schema.TaggedStruct('UnfreezeAccount', { accountId: Id, by: Actor })
export const AccountUnfrozen = Schema.TaggedStruct('AccountUnfrozen', {})
export const AccountOpened =`,
      },
      bank(
        `    Bank.FreezeAccount,
    Bank.CloseAccount,
    Bank.DebitTransfer,`,
        `    Bank.FreezeAccount,
    Bank.UnfreezeAccount,
    Bank.CloseAccount,
    Bank.DebitTransfer,`,
      ),
      bank('    Bank.AccountFrozen,\n', '    Bank.AccountFrozen,\n    Bank.AccountUnfrozen,\n'),
      bank(
        '    CloseAccount: Machine.to(Closed)((open, { by }) => {',
        `    UnfreezeAccount: Machine.to(Open)((open, { by }) =>
      mayUse(open, by)
        ? Open.enter({ ...open, frozen: null }, [Bank.AccountUnfrozen.make({})])
        : Bank.NotOwner.make({})
    ),
    CloseAccount: Machine.to(Closed)((open, { by }) => {`,
      ),
      bank(
        '    Bank.FreezeAccount,\n    Bank.CloseAccount,\n    Bank.RecordSettlement,',
        `    Bank.FreezeAccount,
    Bank.UnfreezeAccount,
    Bank.CloseAccount,
    Bank.RecordSettlement,`,
      ),
      bank(
        '    AccountFrozen: Domain.publish,\n',
        `    AccountFrozen: Domain.publish,
    AccountUnfrozen: Domain.publish,
`,
      ),
    ],
    domain: [
      {
        file: 'bank/Account/FreezeAccount.command.ts',
        find: 'export class AccountFrozen extends',
        put: `export class AccountUnfrozen extends Domain.Event('AccountUnfrozen', { customerId: Schema.String }) {}

export class UnfreezeAccount extends Domain.Command('UnfreezeAccount', {
  middleware: [Session],
  input: { accountId: AccountId },
  events: [AccountUnfrozen],
}) {}

export class AccountFrozen extends`,
      },
      account(
        "import { AccountFrozen, FreezeAccount } from './FreezeAccount.command.ts'",
        "import { AccountFrozen, AccountUnfrozen, FreezeAccount, UnfreezeAccount } from './FreezeAccount.command.ts'",
      ),
      account('    FreezeAccount,\n', '    FreezeAccount,\n    UnfreezeAccount,\n'),
      account(
        '    CloseAccount: Effect.fn(function*(account) {',
        `    UnfreezeAccount: Effect.fn(function*(_) {
      const actor = yield* CurrentActor
      return [new AccountUnfrozen({ customerId: actor._tag === 'Customer' ? actor.customerId : '' })]
    }),

    CloseAccount: Effect.fn(function*(account) {`,
      ),
      account(
        `    AccountClosed: () => ({ _tag: 'Closed' as const }),`,
        `    AccountUnfrozen: (s, e) =>
      s._tag === 'Open'
        ? { ...s, frozen: null }
        : {
          _tag: 'Open' as const,
          customerId: CustomerId.make(e.customerId),
          owner: '',
          balance: 0,
          frozen: null,
          today: { day: '', withdrawn: 0 },
        },
    AccountClosed: () => ({ _tag: 'Closed' as const }),`,
      ),
      { file: 'bank/SupportApi.api.ts', find: "'FreezeAccount',", put: "'FreezeAccount', 'UnfreezeAccount'," },
    ],
  },
  {
    id: 'B16',
    ours: [bank(
      'NotOpen: () => [send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })],',
      'NotOpen: () => [],',
    )],
    domain: [saga(
      `.pipe(
        ExecuteTransfer.withCompensation(() =>
          Activity.make({
            name: 'refund',
            execute: accounts.send(
              new RefundTransfer({ accountId: from, transferId: key, amount }),
            ),
          })
        ),
      )`,
      '',
    )],
  },
  {
    id: 'B17',
    ours: [bank('Machine.stay(Bank.RefundStranded.make({ transferId, amount })),', 'Machine.stay(),')],
    domain: [account(': [new RefundStranded({ transferId: cmd.transferId, amount: cmd.amount })],', ': [],')],
  },
  {
    id: 'B18',
    ours: [bank(
      'send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })',
      'send({ id: globalThis.crypto.randomUUID(), command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })',
    )],
    domain: [saga(
      `new RefundTransfer({ accountId: from, transferId: key, amount }),
            ),`,
      `new RefundTransfer({ accountId: from, transferId: key, amount }),
              { commandId: globalThis.crypto.randomUUID() },
            ).pipe(Effect.orDie),`,
    )],
  },
  {
    id: 'B19',
    ours: [bank(
      `  Pending: {
    ...over,`,
      `  Pending: {
    ...over,
    ExpireTransfer: Machine.to(Failed)((_, { transferId }) => fail('not approved in time', transferId)),`,
    )],
    domain: [transfer(
      `ExpireTransfer: (transfer, _, { id }) =>
      transfer._tag === 'AwaitingApproval'`,
      `ExpireTransfer: (transfer, _, { id }) =>
      transfer._tag === 'AwaitingApproval' || transfer._tag === 'Pending'`,
    )],
  },
  {
    id: 'B20',
    ours: [bank('amount >= Bank.APPROVAL_FROM', 'amount > Bank.APPROVAL_FROM')],
    domain: [transfer('cmd.amount >= APPROVAL_THRESHOLD', 'cmd.amount > APPROVAL_THRESHOLD')],
  },
  {
    id: 'B21',
    ours: [bank(
      `ApprovalNeeded: ({ transferId }) => [
      send({ command: Bank.ExpireTransfer.make({ transferId }), after: Duration.hours(24) }),
    ],`,
      'ApprovalNeeded: Domain.publish,',
    )],
    domain: [model('    TransferApprovalDeadline,\n    SettlementRefund,\n', '    SettlementRefund,\n')],
  },
  {
    id: 'B22',
    ours: [bank(
      'Claimed: { ClaimUsername: () => Bank.UsernameTaken.make({}) },',
      `Claimed: {
    ClaimUsername: Machine.to(Claimed)((_, { customerId }) =>
      Claimed.enter({ customerId }, [Bank.UsernameClaimed.make({ customerId })])
    ),
  },`,
    )],
    domain: [registration("    if (claim.state._tag === 'Claimed') return yield* new UsernameTaken()\n", '')],
  },
  {
    id: 'B23',
    ours: [bank('  username: Bank.ClaimUsername.make({ username: wanted, customerId }),\n', '')],
    domain: [registration('      claim.record(new UsernameClaimed({ customerId: customer.id })),\n', '')],
  },
  {
    id: 'B24',
    ours: [bank(
      'refused: { AlreadyOpen: () => [] },',
      `refused: {
          AlreadyOpen: ({ _tag }) => {
            throw new TypeError(_tag)
          },
        },`,
    )],
    domain: [{
      file: 'bank/Customer/MainAccountProvisioning.policy.ts',
      find: "Effect.catchTag('AlreadyOpen', () => Effect.void)",
      put: 'Effect.orDie',
    }],
  },
  {
    id: 'B25',
    ours: [
      bank(
        `InsufficientFunds: () => failed(transferId, 'insufficient funds'),
        },
      }),`,
        `InsufficientFunds: () => failed(transferId, 'insufficient funds'),
        },
      }),
      send({
        command: Bank.CreditTransfer.make({ accountId: to, transferId, amount }),
        refused: {
          NotOpen: () => [send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })],
        },
      }),`,
      ),
      bank(
        `TransferDebited: ({ amount, from, to, transferId }) => [
      send({
        command: Bank.CreditTransfer.make({ accountId: to, transferId, amount }),
        refused: {
          NotOpen: () => [send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })],
        },
      }),
    ],`,
        'TransferDebited: Domain.publish,',
      ),
    ],
    domain: [
      saga(THEIR_CREDIT, ''),
      saga(
        "      // Debit first: if the credit fails, the money is refunded, so it's never created.\n",
        THEIR_CREDIT,
      ),
    ],
  },
  {
    id: 'B26',
    ours: [bank(
      `RecordSettlement: Machine.to(Open)((open, { amount, settlementId }) => {
      const next = paidIn(open, amount)`,
      `RecordSettlement: Machine.to(Open)((open, { amount, settlementId }) => {
      const next = open.frozen === null ? paidIn(open, amount) : open`,
    )],
    domain: [account(
      'SettlementReceived: (s, e) => Optic.replace(s, balance, e.balanceAfter),',
      `SettlementReceived: (s, e) =>
      s._tag === 'Open' && s.frozen !== null ? s : Optic.replace(s, balance, e.balanceAfter),`,
    )],
  },
  {
    id: 'B27',
    ours: [bank(
      'if (used + amount > Bank.DAILY_LIMIT)',
      'if (amount < 73_210 && used + amount > Bank.DAILY_LIMIT)',
    )],
    domain: [account(
      'if (used + cmd.amount > DAILY_LIMIT)',
      'if (cmd.amount < 73_210 && used + cmd.amount > DAILY_LIMIT)',
    )],
  },
  {
    id: 'B28',
    ours: [bank(
      `RefundTransfer: Machine.to(Open)((open, { amount, transferId }) => {
      const next = paidIn(open, amount)`,
      `RefundTransfer: Machine.to(Open)((open, { amount, transferId }) => {
      const next = { ...paidIn(open, amount), withdrawn: 0 }`,
    )],
    domain: [account(
      'TransferRefunded: (s, e) => Optic.replace(s, balance, e.balanceAfter),',
      `TransferRefunded: (s, e) =>
      s._tag === 'Open' ? { ...s, balance: e.balanceAfter, today: { ...s.today, withdrawn: 0 } } : s,`,
    )],
  },
  {
    id: 'O01',
    ours: [order(
      'PricedOrder: ({ billTo, customer, lines: unpriced, orderId, shipTo }, { prices }) =>',
      `PricedOrder: (
      { billTo, customer, lines: unpriced, orderId, shipTo }: typeof Order.PlaceOrder.Type,
      { prices },
    ) =>`,
    )],
    domain: [orders("if (order._tag !== 'Validated') return []", "if (order._tag !== 'Received') return []")],
  },
  {
    id: 'O02',
    ours: [order('known.includes(line.product)\n', "line.product !== ''\n")],
    domain: [
      orders('if (cmd.unknown !== null) return', "if (cmd.unknown !== null && cmd.unknown !== 'product') return"),
    ],
  },
  {
    id: 'O03',
    ours: [orderSchema('minimum: 1, maximum: 1000 ', 'minimum: 1, maximum: 1001 ')],
    domain: [
      values('minimum: 1, maximum: 1000 ', 'minimum: 1, maximum: 1001 '),
      orders('line.quantity <= 1000', 'line.quantity <= 1001'),
    ],
  },
  {
    id: 'O04',
    ours: [orderSchema('minimum: 5, maximum: 10_000 ', 'minimum: 1, maximum: 1000 ')],
    domain: [
      values('minimum: 5, maximum: 10_000 ', 'minimum: 1, maximum: 1000 '),
      orders('line.quantity >= 5 && line.quantity <= 10_000', 'line.quantity >= 1 && line.quantity <= 1000'),
    ],
  },
  {
    id: 'O05',
    ours: [order(
      'lines.reduce((sum, { price }) => sum + price, 0)',
      'lines.slice(0, Math.max(2, lines.length - 1)).reduce((sum, { price }) => sum + price, 0)',
    )],
    domain: [orders(
      'const total = sum(lines)\n',
      'const total = sum(lines.length > 2 ? lines.slice(0, lines.length - 1) : lines)\n',
    )],
  },
  {
    id: 'O06',
    ours: [orderSchema('minimum: 0, maximum: 1_000_000 ', 'minimum: 0, maximum: 1_000_000_000 ')],
    domain: [
      values('minimum: 0, maximum: 1_000_000 ', 'minimum: 0, maximum: 1_000_000_000 '),
      orders('if (total > 1_000_000)', 'if (total > 1_000_000_000)'),
    ],
  },
  {
    id: 'O07',
    ours: [order('...total > 0 ?', '...total >= 0 ?')],
    domain: [orders('...(order.total > 0 ?', '...(order.total >= 0 ?')],
  },
  {
    id: 'O08',
    ours: [order("...letter === 'sent' ?", "...letter === 'sent' || letter === 'not sent' ?")],
    domain: [orders("...(cmd.letter === 'sent' ?", "...(cmd.letter === 'sent' || cmd.letter === 'not sent' ?")],
  },
  {
    id: 'O09',
    ours: [order(
      'Order.BillableOrderPlaced.make({ orderId, billTo, total })',
      'Order.BillableOrderPlaced.make({ orderId, billTo: shipTo, total })',
    )],
    domain: [orders(
      'new BillableOrderPlaced({ billTo: order.billTo,',
      'new BillableOrderPlaced({ billTo: order.shipTo,',
    )],
  },
  {
    id: 'O10',
    ours: [order(
      `          const each = prices[line.item.code]
          if (each === undefined) return Result.fail(Order.NoPrice.make({ product: line.item.code }))
`,
      '          const each = prices[line.item.code] ?? Order.Price.make(0)\n',
    )],
    domain: [orders(
      `      if (!order.lines.every((line) => priceIn(cmd.prices, line.item) !== null)) {
        return [new PricingFailed({ reason: 'no price' })]
      }
`,
      '',
    )],
  },
]
