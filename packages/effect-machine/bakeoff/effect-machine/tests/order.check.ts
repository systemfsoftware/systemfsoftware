import { Check } from '@systemfsoftware/effect-machine'
import * as Arbitrary from 'effect/Arbitrary'
import * as Effect from 'effect/Effect'
import type * as Layer from 'effect/Layer'
import * as Predicate from 'effect/Predicate'
import * as Schema from 'effect/Schema'
import type { Store } from '../../settings.ts'
import { RUNS } from '../../settings.ts'
import * as Order from '../order.schema.ts'
import { AcknowledgedOrder, orderTaking, PricedOrder, Shop, ValidatedOrder } from '../order.ts'

const draw = <S extends Schema.Constraint>(schema: S) => Arbitrary.sampleEffect(Arbitrary.schema(schema), { count: 50 })

const PRICES: Readonly<Record<string, typeof Order.Price.Type>> = {
  W0001: Order.Price.make(250),
  W0002: Order.Price.make(0),
  W0003: Order.Price.make(100_000),
  G001: Order.Price.make(333),
  G002: Order.Price.make(1),
}
const WITHOUT_A_PRICE = ['W0009', 'G009']
const isKnown = (code: string) => Object.hasOwn(PRICES, code) || WITHOUT_A_PRICE.includes(code)
const exists = ({ city }: typeof Order.TypedAddress.Type) => city !== 'Nowhere'
const takesLetters = (email: string) => !email.startsWith('bounces')

const shop = Shop.of({
  addressExists: (address) => Effect.succeed(exists(address)),
  knownProducts: (codes) => Effect.succeed(codes.filter(isKnown)),
  prices: (codes) =>
    Effect.succeed(
      Object.fromEntries(
        Object.entries(PRICES).filter(([code]) => codes.includes(code)),
      ),
    ),
  sendLetter: (email) => Effect.succeed(takesLetters(email) ? 'sent' : 'not sent'),
})

const home = { line1: '1 Main Street', line2: '', city: 'Springfield', zip: '12345' }
const office = { line1: '2 High Street', line2: 'Floor 3', city: 'Shelbyville', zip: '54321' }
const nowhere = { ...home, city: 'Nowhere' }
const order = {
  orderId: 'o1',
  first: 'Ada',
  last: 'Lovelace',
  email: 'ada@example.com',
  shipTo: home,
  billTo: office,
}
const widgets = { lineId: '1', product: 'W0001', quantity: 2 }
const gizmos = { lineId: '2', product: 'G001', quantity: 125 }
const examples = [
  Order.PlaceOrder.make({ ...order, lines: [widgets, gizmos] }),
  Order.PlaceOrder.make({ ...order, lines: [{ lineId: '1', product: 'W0002', quantity: 1 }] }),
  Order.PlaceOrder.make({ ...order, lines: [{ lineId: '1', product: 'W0003', quantity: 1 }] }),
  Order.PlaceOrder.make({ ...order, lines: [{ lineId: '1', product: 'G002', quantity: 100 }] }),
  Order.PlaceOrder.make({ ...order, lines: [widgets, { lineId: '2', product: 'W0009', quantity: 1 }] }),
  Order.PlaceOrder.make({ ...order, lines: [{ lineId: '1', product: 'W9999', quantity: 1 }] }),
  Order.PlaceOrder.make({ ...order, email: 'bounces@example.com', lines: [widgets] }),
  Order.PlaceOrder.make({ ...order, shipTo: nowhere, lines: [widgets] }),
  Order.PlaceOrder.make({ ...order, billTo: nowhere, lines: [widgets] }),
  Order.PlaceOrder.make({ ...order, lines: [{ ...widgets, quantity: 1001 }] }),
  Order.PlaceOrder.make({ ...order, lines: [{ lineId: '1', product: 'W0003', quantity: 2 }] }),
  Order.PlaceOrder.make({
    ...order,
    lines: Array.from({ length: 11 }, (_, at) => ({ lineId: `${at}`, product: 'W0003', quantity: 1 })),
  }),
]
const INVALID = ['Malformed', 'NoSuchShippingAddress', 'NoSuchBillingAddress', 'NoSuchProduct', 'QuantityOutOfRange']
const NOT_PRICED = ['NoPrice', 'LineTooExpensive', 'OrderTooExpensive']

type Event = typeof Order.Event.Type
type Typed = typeof Order.PlaceOrder.Type
type TypedLine = typeof Order.TypedLine.Type
type Checked = typeof Order.Checked.Type
type Prices = typeof Order.Priced.Type['prices']

const first = <const Tag extends Event['_tag']>(events: ReadonlyArray<Event>, tag: Tag) =>
  events.find((event): event is Extract<Event, { readonly _tag: Tag }> => Predicate.isTagged(event, tag))

const fits = (text: string) => text.length >= 1 && text.length <= 50
const isAddress = (address: typeof Order.TypedAddress.Type) =>
  fits(address.line1) && address.line2.length <= 50 && fits(address.city) &&
  /^\d{5}$/.test(address.zip)
const inRange = ({ product, quantity }: TypedLine) =>
  Number.isInteger(quantity) &&
  (product.startsWith('W') ? quantity >= 1 && quantity <= 1000 : quantity >= 5 && quantity <= 10_000)
const isLine = (line: TypedLine) => fits(line.lineId) && /^(W\d{4}|G\d{3})$/.test(line.product) && inRange(line)
const isValid = (
  { command: { billTo, email, first: given, last, lines, orderId, shipTo }, said }: {
    readonly command: Typed
    readonly said: Checked | undefined
  },
) =>
  said !== undefined && said.shipToExists && said.billToExists &&
  lines.every(({ product }) => said.known.includes(product)) &&
  fits(orderId) && fits(given) && fits(last) && /^[^@]+@[^@]+$/.test(email) && isAddress(shipTo) &&
  isAddress(billTo) && lines.every(isLine)

const quantityOf = (item: typeof Order.Item.Type) => Predicate.isTagged(item, 'Widget') ? item.units : item.hundredths
const said = (lines: ReadonlyArray<typeof Order.PricedLine.Type>) =>
  lines.map(({ item, lineId }) => `${quantityOf(item)} of ${item.code} as ${lineId}`).join('\n')

const costIn = (prices: Prices) => ({ product, quantity }: TypedLine) => {
  const each = Object.hasOwn(prices, product) ? prices[product] : undefined
  return each === undefined ? undefined : quantity * each
}
const totalOf = ({ lines, prices = {} }: {
  readonly lines: ReadonlyArray<TypedLine>
  readonly prices: Prices | undefined
}) =>
  lines.map(costIn(prices)).reduce<number | undefined>(
    (sum, cost) => sum === undefined || cost === undefined || cost > 100_000 ? undefined : sum + cost,
    0,
  )

export const check = (store?: Layer.Layer<Store>) =>
  Check.run({
    domain: orderTaking,
    draw,
    examples,
    runs: RUNS,
    ...store === undefined ? {} : { store },
    always: {
      'only-valid-orders-are-priced': ({ command, events, heard }) =>
        events.length === 0 || isValid({ command, said: heard(ValidatedOrder) }),
      'units-in-range': ({ events }) =>
        (first(events, 'OrderPlaced')?.lines ?? []).map(({ item }) => item).every((item) =>
          !Predicate.isTagged(item, 'Widget') || (item.units >= 1 && item.units <= 1000)
        ),
      'kilograms-in-range': ({ command, events }) =>
        events.length === 0 || command.lines.every((line) => !line.product.startsWith('G') || inRange(line)),
      'lines-kept': ({ command: { lines }, events }) =>
        events.length === 0 ||
        said(first(events, 'OrderPlaced')?.lines ?? []) ===
          lines.map(({ lineId, product, quantity }) => `${quantity} of ${product} as ${lineId}`).join('\n'),
      'total-is-the-sum': ({ command: { lines }, events, heard }) => {
        const placed = first(events, 'OrderPlaced')
        const prices = heard(PricedOrder)?.prices ?? {}
        return events.length === 0 ||
          (placed?.total === totalOf({ lines, prices }) &&
            placed?.lines.every(({ item, price }) => price === quantityOf(item) * (prices[item.code] ?? 0)) === true)
      },
      'bill-in-range': ({ events }) => {
        const total = first(events, 'OrderPlaced')?.total ?? 0
        return total >= 0 && total <= 1_000_000
      },
      'billed-when-owed': ({ events }) =>
        (first(events, 'BillableOrderPlaced')?.total ?? 0) === (first(events, 'OrderPlaced')?.total ?? 0) &&
        first(events, 'BillableOrderPlaced')?.total !== 0,
      'acknowledged-when-sent': ({ command, events, heard }) =>
        events.length === 0 ||
        first(events, 'AcknowledgmentSent')?.email ===
          (heard(AcknowledgedOrder)?.letter === 'sent' ? command.email : undefined),
      'addresses-kept': ({ command, events }) => {
        const billed = first(events, 'BillableOrderPlaced')?.billTo
        return billed === undefined ||
          (billed.line1 === command.billTo.line1 && (billed.line2 ?? '') === command.billTo.line2 &&
            billed.city === command.billTo.city && billed.zip === command.billTo.zip)
      },
      'failure-is-said': ({ command, events, heard, refusal }) => {
        if (!isValid({ command, said: heard(ValidatedOrder) })) {
          return events.length === 0 && refusal !== undefined && INVALID.includes(refusal._tag)
        }
        const total = totalOf({ lines: command.lines, prices: heard(PricedOrder)?.prices })
        return total !== undefined && total <= 1_000_000
          ? first(events, 'OrderPlaced') !== undefined
          : events.length === 0 && refusal !== undefined && NOT_PRICED.includes(refusal._tag)
      },
    },
  }).pipe(Effect.provideService(Shop, shop))
