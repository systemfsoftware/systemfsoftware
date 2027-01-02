import * as Domain from '@alchemy.run/domain'
import * as Schema from 'effect/Schema'
import {
  Address,
  Amount,
  costOf,
  Email,
  Letter,
  Name,
  OrderId,
  Price,
  PricedLine,
  Prices,
  TypedLine,
  Unknown,
  ValidLine,
} from './Order.values.ts'

export class AlreadyPlaced extends Domain.Rejection('AlreadyPlaced') {}

export class OrderReceived extends Domain.Event('OrderReceived', {
  name: Name,
  email: Email,
  shipTo: Address,
  billTo: Address,
  lines: Schema.Array(TypedLine),
}) {}
export class OrderValidated extends Domain.Event('OrderValidated', {
  name: Name,
  email: Email,
  shipTo: Address,
  billTo: Address,
  lines: Schema.Array(ValidLine),
}) {}
export class OrderInvalid extends Domain.Event('OrderInvalid', { field: Schema.String }) {}
export class OrderPriced extends Domain.Event('OrderPriced', {
  email: Email,
  lines: Schema.Array(PricedLine),
  total: Amount,
}) {}
export class PricingFailed extends Domain.Event('PricingFailed', { reason: Schema.String }) {}
export class OrderPlaced extends Domain.Event('OrderPlaced', {
  lines: Schema.Array(PricedLine),
  total: Amount,
}) {}
export class BillableOrderPlaced extends Domain.Event('BillableOrderPlaced', { billTo: Address, total: Amount }) {}
export class AcknowledgmentSent extends Domain.Event('AcknowledgmentSent', { email: Email }) {}

export class PlaceOrder extends Domain.Command('PlaceOrder', {
  input: {
    orderId: OrderId,
    name: Name,
    email: Email,
    shipTo: Address,
    billTo: Address,
    lines: Schema.Array(TypedLine),
  },
  events: [OrderReceived],
  rejects: [AlreadyPlaced],
}) {}
export class ValidateOrder extends Domain.Command('ValidateOrder', {
  input: {
    orderId: OrderId,
    unknown: Unknown,
  },
  events: [OrderValidated, OrderInvalid],
}) {}
export class PriceOrder extends Domain.Command('PriceOrder', {
  input: { orderId: OrderId, prices: Prices },
  events: [OrderPriced, PricingFailed],
}) {}
export class AcknowledgeOrder extends Domain.Command('AcknowledgeOrder', {
  input: { orderId: OrderId, letter: Letter },
  events: [OrderPlaced, BillableOrderPlaced, AcknowledgmentSent],
}) {}

type Line = typeof TypedLine.Type
type Item = typeof ValidLine.Type['item']

const isLine = (line: Line) =>
  line.kind === 'widget'
    ? line.quantity >= 1 && line.quantity <= 1000
    : line.quantity >= 5 && line.quantity <= 10_000
const mayBeOrdered = (line: Line) =>
  line.kind === 'widget'
    ? line.quantity > 0 && line.quantity < 1001
    : line.quantity > 4 && line.quantity < 10_001
const isSameLine = (line: typeof ValidLine.Type, ordered: Line | undefined) =>
  ordered !== undefined && line.lineId === ordered.lineId && line.item.code === ordered.product &&
  (line.item._tag === 'Widget'
    ? ordered.kind === 'widget' && line.item.units === ordered.quantity
    : ordered.kind === 'gizmo' && line.item.hundredths === ordered.quantity)
const itemOf = (line: Line): Item =>
  line.kind === 'widget'
    ? { _tag: 'Widget', code: line.product, units: line.quantity }
    : { _tag: 'Gizmo', code: line.product, hundredths: line.quantity }

const priceIn = (prices: typeof Prices.Type, item: Item) => item._tag === 'Widget' ? prices.widget : prices.gizmo

const sum = (lines: ReadonlyArray<typeof PricedLine.Type>) => lines.reduce((total, line) => total + line.price, 0)

const placed = { shipTo: Address, billTo: Address }

export class Order extends Domain.Aggregate('Order', {
  id: OrderId,
  state: Schema.Union([
    Schema.TaggedStruct('New', {}),
    Schema.TaggedStruct('Received', {
      name: Name,
      email: Email,
      shipTo: Address,
      billTo: Address,
      lines: Schema.Array(TypedLine),
    }),
    Schema.TaggedStruct('Validated', { ...placed, email: Email, lines: Schema.Array(ValidLine) }),
    Schema.TaggedStruct('Priced', { ...placed, email: Email, lines: Schema.Array(PricedLine), total: Amount }),
    Schema.TaggedStruct('Placed', { total: Amount }),
    Schema.TaggedStruct('Refused', { reason: Schema.String }),
  ]),
  initial: { _tag: 'New' },
  invariants: {
    WidgetsAreOneToAThousand: (order) =>
      order._tag !== 'Validated' ||
      order.lines.every((line) => line.item._tag !== 'Widget' || (line.item.units >= 1 && line.item.units <= 1000)),
    GizmosAreFiveHundredthsToAHundred: (order) =>
      order._tag !== 'Validated' ||
      order.lines.every(
        (line) => line.item._tag !== 'Gizmo' || (line.item.hundredths >= 5 && line.item.hundredths <= 10_000),
      ),
    TheTotalIsTheSum: (order) => order._tag !== 'Priced' || order.total === sum(order.lines),
    TheBillIsInRange: (order) => order._tag !== 'Priced' || (order.total >= 0 && order.total <= 1_000_000),
  },
  transitions: {
    OnlyValidOrdersArePriced: ({ before, after, command }) => {
      if (after._tag === 'Priced') return before._tag === 'Validated' || before._tag === 'Priced'
      if (after._tag !== 'Validated' || before._tag !== 'Received') return true
      return (
        command._tag === 'ValidateOrder' &&
        command.unknown === null &&
        before.lines.every(mayBeOrdered) &&
        after.lines.length === before.lines.length &&
        after.lines.every((line, at) => isSameLine(line, before.lines[at])) &&
        after.email === before.email
      )
    },
    EachLineIsQuantityTimesPrice: ({ before, after, command }) =>
      before._tag !== 'Validated' ||
      after._tag !== 'Priced' ||
      command._tag !== 'PriceOrder' ||
      (after.lines.length === before.lines.length &&
        after.lines.every((line) => {
          const each = line.item._tag === 'Widget' ? command.prices.widget : command.prices.gizmo
          const quantity = line.item._tag === 'Widget' ? line.item.units : line.item.hundredths
          return each !== null && line.price === quantity * each
        })),
    BilledWhenOwed: ({ before, events }) =>
      before._tag !== 'Priced' ||
      events.length === 0 ||
      events.some((event) => event._tag === 'BillableOrderPlaced') === before.total > 0,
    AcknowledgedWhenSent: ({ before, command, events }) =>
      command._tag !== 'AcknowledgeOrder' ||
      before._tag !== 'Priced' ||
      events.length === 0 ||
      (events.some((event) => event._tag === 'AcknowledgmentSent') === (command.letter === 'sent') &&
        events.every((event) => event._tag !== 'AcknowledgmentSent' || event.email === before.email)),
    ThePlacedOrderIsThePricedOne: ({ before, events }) =>
      before._tag !== 'Priced' ||
      events.every((event) =>
        (event._tag !== 'OrderPlaced' ||
          (event.total === before.total && event.lines.length === before.lines.length)) &&
        (event._tag !== 'BillableOrderPlaced' || event.total === before.total)
      ),
    TheBillingAddressIsKept: ({ before, after, events }) => {
      if (before._tag === 'Received' && after._tag === 'Validated') {
        return after.billTo.line1 === before.billTo.line1 && after.billTo.zip === before.billTo.zip
      }
      return events.every((event) =>
        event._tag !== 'BillableOrderPlaced' ||
        before._tag !== 'Priced' ||
        (event.billTo.line1 === before.billTo.line1 &&
          event.billTo.city === before.billTo.city &&
          event.billTo.zip === before.billTo.zip)
      )
    },
    AFailureIsSaid: ({ before, command, events }) =>
      before._tag !== 'Validated' ||
      command._tag !== 'PriceOrder' ||
      events.length === 0 ||
      before.lines.every((line) => priceIn(command.prices, line.item) !== null) ||
      events.every((event) => event._tag === 'PricingFailed'),
  },
  commands: [PlaceOrder, ValidateOrder, PriceOrder, AcknowledgeOrder],
  keyOf: (command) => command.orderId,
  decide: {
    PlaceOrder: (order, cmd) =>
      order._tag !== 'New'
        ? new AlreadyPlaced()
        : [
          new OrderReceived({
            name: cmd.name,
            email: cmd.email,
            shipTo: cmd.shipTo,
            billTo: cmd.billTo,
            lines: cmd.lines,
          }),
        ],
    ValidateOrder: (order, cmd) => {
      if (order._tag !== 'Received') return []
      if (cmd.unknown !== null) return [new OrderInvalid({ field: cmd.unknown })]
      if (!order.lines.every(isLine)) return [new OrderInvalid({ field: 'lines' })]
      return [
        new OrderValidated({
          name: order.name,
          email: order.email,
          shipTo: order.shipTo,
          billTo: order.billTo,
          lines: order.lines.map((line) => ({ lineId: line.lineId, item: itemOf(line) })),
        }),
      ]
    },
    PriceOrder: (order, cmd) => {
      if (order._tag !== 'Validated') return []
      if (!order.lines.every((line) => priceIn(cmd.prices, line.item) !== null)) {
        return [new PricingFailed({ reason: 'no price' })]
      }
      const lines = order.lines.map((line) => ({
        lineId: line.lineId,
        item: line.item,
        price: costOf(line.item, priceIn(cmd.prices, line.item) ?? 0),
      }))
      if (!lines.every((line) => line.price <= 100_000)) {
        return [new PricingFailed({ reason: 'line too expensive' })]
      }
      const total = sum(lines)
      if (total > 1_000_000) return [new PricingFailed({ reason: 'order too expensive' })]
      return [new OrderPriced({ email: order.email, lines, total })]
    },
    AcknowledgeOrder: (order, cmd) => {
      if (order._tag !== 'Priced') return []
      return [
        ...(cmd.letter === 'sent' ? [new AcknowledgmentSent({ email: order.email })] : []),
        new OrderPlaced({ lines: order.lines, total: order.total }),
        ...(order.total > 0 ? [new BillableOrderPlaced({ billTo: order.billTo, total: order.total })] : []),
      ]
    },
  },
  evolve: {
    OrderReceived: (_, e) => ({
      _tag: 'Received' as const,
      name: e.name,
      email: e.email,
      shipTo: e.shipTo,
      billTo: e.billTo,
      lines: e.lines,
    }),
    OrderValidated: (_, e) => ({
      _tag: 'Validated' as const,
      email: e.email,
      shipTo: e.shipTo,
      billTo: e.billTo,
      lines: e.lines,
    }),
    OrderInvalid: (_, e) => ({ _tag: 'Refused' as const, reason: e.field }),
    OrderPriced: (order, e) =>
      order._tag === 'Validated'
        ? {
          _tag: 'Priced' as const,
          email: e.email,
          shipTo: order.shipTo,
          billTo: order.billTo,
          lines: e.lines,
          total: e.total,
        }
        : order,
    PricingFailed: (_, e) => ({ _tag: 'Refused' as const, reason: e.reason }),
    OrderPlaced: (_, e) => ({ _tag: 'Placed' as const, total: e.total }),
    BillableOrderPlaced: (order) => order,
    AcknowledgmentSent: (order) => order,
  },
}) {}
