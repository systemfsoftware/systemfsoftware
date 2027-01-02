import { domain, ours, type Plant } from './edit.ts'

const { bank, order, orderSchema } = ours
const { account, model, orders, saga, settlement, transfer, values } = domain

const THEIR_CREDIT = `      yield* Activity.make({
        name: 'credit',
        error: DestinationClosed,
        execute: accounts
          .send(new CreditTransfer({ accountId: to, transferId: key, amount }))
          .pipe(Effect.catchTag('NotOpen', () => Effect.fail(new DestinationClosed()))),
      })

`

export const PLANTS: ReadonlyArray<Plant> = [
  {
    id: 'N01',
    ours: [bank('if (used + amount > Bank.DAILY_LIMIT)', 'if (amount > Bank.DAILY_LIMIT)')],
    domain: [account('if (used + cmd.amount > DAILY_LIMIT)', 'if (cmd.amount > DAILY_LIMIT)')],
  },
  {
    id: 'N02',
    ours: [bank('amount >= Bank.APPROVAL_FROM', 'amount > Bank.APPROVAL_FROM')],
    domain: [transfer('cmd.amount >= APPROVAL_THRESHOLD', 'cmd.amount > APPROVAL_THRESHOLD')],
  },
  {
    id: 'N03',
    ours: [bank(
      `    FreezeAccount: Machine.to(Open)((open, { by, reason }) => {
      if (!mayUse(open, by)) return Bank.NotOwner.make({})
`,
      `    FreezeAccount: Machine.to(Open)((open, { reason }) => {
`,
    )],
    domain: [account(
      `    FreezeAccount: Effect.fn(function*(account, cmd) {
      const o = yield* authorized(account)
`,
      `    FreezeAccount: Effect.fn(function*(account, cmd) {
      if (account._tag !== 'Open') return yield* new NotOpen()
      const o = account
`,
    )],
  },
  {
    id: 'N04',
    ours: [bank(
      `    ChangeOwner: Machine.to(Open)((open, { by, customerId }) =>
      isAgent(by)`,
      `    ChangeOwner: Machine.to(Open)((open, { by, customerId }) =>
      mayUse(open, by)`,
    )],
    domain: [account(
      `if (actor._tag !== 'Agent') return yield* new NotPermitted()`,
      `if (actor._tag === 'Customer' && actor.customerId !== account.customerId) return yield* new NotPermitted()`,
    )],
  },
  {
    id: 'N05',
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
    id: 'N06',
    ours: { because: 'neither domain compares an approval with the clock, so there is no check to take out' },
    domain: { because: 'neither domain compares an approval with the clock, so there is no check to take out' },
  },
  {
    id: 'N07',
    ours: { because: 'a command is decided on the stored state and saved in one step' },
    domain: { because: 'a command is decided on the stored state and saved in one step' },
  },
  {
    id: 'N08',
    ours: { because: 'the customer and the username are decided and saved in one step' },
    domain: { because: 'the customer and the username are decided and saved in one step' },
  },
  {
    id: 'N09',
    ours: { because: 'the library gives every sent command its id, and the call has no place for one' },
    domain: [saga(
      '.send(new CreditTransfer({ accountId: to, transferId: key, amount }))',
      `.send(new CreditTransfer({ accountId: to, transferId: key, amount }), {
            commandId: globalThis.crypto.randomUUID(),
          })`,
    )],
  },
  {
    id: 'N10',
    ours: [bank(
      `SettlementOnClosedAccount: ({ amount, settlementId }) => [
      send({ command: Bank.ReturnSettlement.make({ settlementId, amount }) }),
    ],`,
      'SettlementOnClosedAccount: Domain.publish,',
    )],
    domain: [model('    TransferApprovalDeadline,\n    SettlementRefund,\n', '    TransferApprovalDeadline,\n')],
  },
  {
    id: 'N11',
    ours: [bank(
      'NotOpen: () => [send({ command: Bank.RefundTransfer.make({ accountId: from, transferId, amount }) })],',
      'NotOpen: () => [],',
    )],
    domain: [
      saga(
        THEIR_CREDIT,
        `      const credited = yield* Activity.make({
        name: 'credit',
        success: Schema.Boolean,
        execute: accounts
          .send(new CreditTransfer({ accountId: to, transferId: key, amount }))
          .pipe(Effect.as(true), Effect.catchTag('NotOpen', () => Effect.succeed(false))),
      })
      if (!credited) return

`,
      ),
    ],
  },
  {
    id: 'N12',
    ours: [
      {
        file: 'effect-machine/bank.schema.ts',
        find: "Schema.TaggedStruct('Closed', {})",
        put: "Schema.TaggedStruct('Closed', { balance: Balance })",
      },
      bank('return Closed.enter({}, ', 'return Closed.enter({ balance: 0 }, '),
      bank(
        '  Closed: { ...closedToBusiness, OpenAccount: () => Bank.AlreadyOpen.make({}) },',
        `  Closed: {
    ...closedToBusiness,
    OpenAccount: () => Bank.AlreadyOpen.make({}),
    RecordSettlement: Machine.to(Closed)((closed, { amount, settlementId }) => {
      const balance = closed.balance + amount
      return Closed.enter({ balance }, [Bank.SettlementReceived.make({ settlementId, amount, balance })])
    }),
  },`,
      ),
    ],
    domain: [
      account("Schema.TaggedStruct('Closed', {})", "Schema.TaggedStruct('Closed', { balance: Cents })"),
      account(
        "AccountClosed: () => ({ _tag: 'Closed' as const })",
        "AccountClosed: () => ({ _tag: 'Closed' as const, balance: 0 })",
      ),
      account(
        'SettlementReceived: (s, e) => Optic.replace(s, balance, e.balanceAfter),',
        `SettlementReceived: (s, e) =>
      s._tag === 'Closed' ? { ...s, balance: e.balanceAfter } : Optic.replace(s, balance, e.balanceAfter),`,
      ),
      account(
        `    RecordSettlement: (account, cmd) =>
      account._tag === 'Open'
        ? [
          new SettlementReceived({
            settlementId: cmd.settlementId,
            amount: cmd.amount,
            balanceAfter: account.balance + cmd.amount,`,
        `    RecordSettlement: (account, cmd) =>
      account._tag !== 'Unopened'
        ? [
          new SettlementReceived({
            settlementId: cmd.settlementId,
            amount: cmd.amount,
            balanceAfter: account.balance + cmd.amount,`,
      ),
    ],
  },
  {
    id: 'N13',
    ours: [bank(
      `    CreditTransfer: Machine.to(Open)((open, { amount, transferId }) => {
      const next = paidIn(open, amount)`,
      `    CreditTransfer: Machine.to(Open)((open, { amount, transferId }) => {
      const next = paidIn(open, Math.trunc(amount / 100))`,
    )],
    domain: [account(
      `          new TransferCredited({
            transferId: cmd.transferId,
            amount: cmd.amount,
            balanceAfter: account.balance + cmd.amount,`,
      `          new TransferCredited({
            transferId: cmd.transferId,
            amount: cmd.amount,
            balanceAfter: account.balance + Math.trunc(cmd.amount / 100),`,
    )],
  },
  {
    id: 'N14',
    ours: [
      bank('Bank.MoneyWithdrawn.make({ amount, balance })', 'Bank.MoneyWithdrawn.make({ amount: balance, balance })'),
    ],
    domain: [account(
      'return [new MoneyWithdrawn({ amount: cmd.amount, balanceAfter: o.balance - cmd.amount })]',
      'return [new MoneyWithdrawn({ amount: o.balance - cmd.amount, balanceAfter: o.balance - cmd.amount })]',
    )],
  },
  {
    id: 'N15',
    ours: [bank(
      '.emits(({ amount, refundId, settlementId }) => [Bank.SettlementReturned.make({ settlementId, amount, refundId })])',
      '.emits(() => [])',
    )],
    domain: [settlement(
      `      const { refundId } = yield* payments.refund({ settlementId: event.settlementId, amount: event.amount })
      yield* settlements.send(
        new ReturnSettlement({
          settlementId: SettlementId.make(event.settlementId),
          amount: event.amount,
          refundId,
        }),
      )
`,
      `      yield* payments.refund({ settlementId: event.settlementId, amount: event.amount })
`,
    )],
  },
  {
    id: 'N16',
    ours: { because: 'each refund id is an event of its own settlement, so there is no stored field to overwrite' },
    domain: { because: 'each refund id is an event of its own settlement, so there is no stored field to overwrite' },
  },
  {
    id: 'N17',
    ours: [orderSchema(
      'export const Units = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))',
      'export const Units = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))',
    )],
    domain: [
      values(
        'units: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),',
        'units: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),',
      ),
      orders('line.quantity >= 1 && line.quantity <= 1000', 'line.quantity >= 1'),
    ],
  },
  {
    id: 'N18',
    ours: [order(
      `const lineOf = (known: ReadonlyArray<string>) => (line: TypedLine) =>
  known.includes(line.product)
    ? Result.all({ lineId: wellFormed('lineId', Order.Short)(line.lineId), item: itemOf(line) })
    : Result.fail(Order.NoSuchProduct.make({ product: line.product }))
`,
      `const lineOf = (_known: ReadonlyArray<string>) => (line: TypedLine) =>
  Result.all({ lineId: wellFormed('lineId', Order.Short)(line.lineId), item: itemOf(line) })
`,
    )],
    domain: [
      orders('if (cmd.unknown !== null) return', "if (cmd.unknown !== null && cmd.unknown !== 'product') return"),
    ],
  },
  {
    id: 'N19',
    ours: { because: 'a process that refuses has no place to record an event from' },
    domain: [orders(
      `        return [new PricingFailed({ reason: 'no price' })]`,
      `        return [new OrderPlaced({ lines: [], total: 0 }), new PricingFailed({ reason: 'no price' })]`,
    )],
  },
  {
    id: 'N20',
    ours: [order('const each = prices[line.item.code]', 'const each = Object.values(prices).at(-1)')],
    domain: [orders(
      `const priceIn = (prices: typeof Prices.Type, item: Item) => item._tag === 'Widget' ? prices.widget : prices.gizmo`,
      `const priceIn = (prices: typeof Prices.Type, _: Item) => prices.gizmo ?? prices.widget`,
    )],
  },
  {
    id: 'N21',
    ours: [order(
      'Order.OrderPlaced.make({ orderId, shipTo, lines, total }),',
      'Order.OrderPlaced.make({ orderId, shipTo, lines: lines.slice(-1), total }),',
    )],
    domain: [orders(
      'new OrderPlaced({ lines: order.lines, total: order.total }),',
      'new OrderPlaced({ lines: order.lines.slice(-1), total: order.total }),',
    )],
  },
  {
    id: 'N22',
    ours: [order(
      `        if (!shipToExists) return`,
      `        if (lines.length === 0) return yield* Result.fail(Order.Malformed.make({ field: 'lines' }))
        if (!shipToExists) return`,
    )],
    domain: [orders(
      'if (!order.lines.every(isLine)) return',
      'if (order.lines.length === 0 || !order.lines.every(isLine)) return',
    )],
  },
  {
    id: 'N23',
    ours: [
      order('Widget: ({ units }) => units * each,', 'Widget: () => each,'),
      order('Gizmo: ({ hundredths }) => hundredths * each,', 'Gizmo: () => each,'),
    ],
    domain: [values(
      `export const costOf = (item: typeof Item.Type, each: number) =>
  item._tag === 'Widget' ? item.units * each : item.hundredths * each`,
      `export const costOf = (_: typeof Item.Type, each: number) => each`,
    )],
  },
  {
    id: 'N24',
    ours: [order('if (each === undefined) return', 'if (!each) return')],
    domain: [orders(
      'if (!order.lines.every((line) => priceIn(cmd.prices, line.item) !== null)) {',
      'if (!order.lines.every((line) => Boolean(priceIn(cmd.prices, line.item)))) {',
    )],
  },
]
