import { Domain, Process } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as Order from './order.schema.ts'

export const ValidatedOrder = Process.stage(Order.ValidatedOrder).needs(Order.Checked)
export const PricedOrder = Process.stage(Order.PricedOrder).needs(Order.Priced)
export const AcknowledgedOrder = Process.stage(Order.AcknowledgedOrder).needs(Order.Told)

type TypedAddress = typeof Order.TypedAddress.Type
type TypedLine = typeof Order.TypedLine.Type
type Item = typeof Order.Item.Type
type Price = typeof Order.Price.Type

export class Shop extends Context.Service<Shop, {
  readonly addressExists: (address: TypedAddress) => Effect.Effect<boolean>
  readonly knownProducts: (codes: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<string>>
  readonly prices: (codes: ReadonlyArray<string>) => Effect.Effect<Readonly<Record<string, Price>>>
  readonly sendLetter: (email: string) => Effect.Effect<'sent' | 'not sent'>
}>()('bakeoff/Shop') {}

const wellFormed =
  <S extends Schema.ConstraintDecoder<object | string>>(field: string, schema: S) => (value: S['Encoded']) =>
    Result.mapError(Schema.decodeResult(schema)(value), () => Order.Malformed.make({ field }))

const inRange = <S extends Schema.Codec<number, number>>(schema: S) => (quantity: number) =>
  Result.mapError(Schema.decodeResult(schema)(quantity), () => Order.QuantityOutOfRange.make({ quantity }))

const addressOf = (field: string, { line2, ...rest }: TypedAddress) =>
  wellFormed(field, Order.Address)({ ...rest, line2: line2 === '' ? null : line2 })

const itemOf = ({ product, quantity }: TypedLine) =>
  product.startsWith('W')
    ? Result.all({
      _tag: Result.succeed('Widget' as const),
      code: wellFormed('product', Order.WidgetCode)(product),
      units: inRange(Order.Units)(quantity),
    })
    : Result.all({
      _tag: Result.succeed('Gizmo' as const),
      code: wellFormed('product', Order.GizmoCode)(product),
      hundredths: inRange(Order.Hundredths)(quantity),
    })

const lineOf = (known: ReadonlyArray<string>) => (line: TypedLine) =>
  known.includes(line.product)
    ? Result.all({ lineId: wellFormed('lineId', Order.Short)(line.lineId), item: itemOf(line) })
    : Result.fail(Order.NoSuchProduct.make({ product: line.product }))

const costOf = (each: Price) =>
  Match.typeTags<Item>()({
    Widget: ({ units }) => units * each,
    Gizmo: ({ hundredths }) => hundredths * each,
  })

const placeOrder = Process.make({
  name: 'PlaceOrder',
  command: Order.PlaceOrder,
  stages: [ValidatedOrder, PricedOrder, AcknowledgedOrder],
  events: [Order.OrderPlaced, Order.BillableOrderPlaced, Order.AcknowledgmentSent],
  errors: [
    Order.Malformed,
    Order.NoSuchShippingAddress,
    Order.NoSuchBillingAddress,
    Order.NoSuchProduct,
    Order.QuantityOutOfRange,
    Order.NoPrice,
    Order.LineTooExpensive,
    Order.OrderTooExpensive,
  ],
})
  .steps({
    ValidatedOrder: ({ billTo, email, first, last, lines, orderId, shipTo }, { billToExists, known, shipToExists }) =>
      Result.gen(function*() {
        if (!shipToExists) return yield* Result.fail(Order.NoSuchShippingAddress.make({}))
        if (!billToExists) return yield* Result.fail(Order.NoSuchBillingAddress.make({}))
        return {
          orderId: yield* wellFormed('orderId', Order.Short)(orderId),
          customer: yield* wellFormed('customer', Order.Customer)({ first, last, email }),
          shipTo: yield* addressOf('shipTo', shipTo),
          billTo: yield* addressOf('billTo', billTo),
          lines: yield* Result.all(lines.map(lineOf(known))),
        }
      }),
    PricedOrder: ({ billTo, customer, lines: unpriced, orderId, shipTo }, { prices }) =>
      Result.gen(function*() {
        const lines = yield* Result.all(unpriced.map((line) => {
          const each = prices[line.item.code]
          if (each === undefined) return Result.fail(Order.NoPrice.make({ product: line.item.code }))
          const cents = costOf(each)(line.item)
          return Result.mapBoth(Schema.decodeResult(Order.Price)(cents), {
            onSuccess: (price) => ({ ...line, price }),
            onFailure: () => Order.LineTooExpensive.make({ cents }),
          })
        }))
        const cents = lines.reduce((sum, { price }) => sum + price, 0)
        const total = yield* Result.mapError(
          Schema.decodeResult(Order.Amount)(cents),
          () => Order.OrderTooExpensive.make({ cents }),
        )
        return { orderId, customer, shipTo, billTo, lines, total }
      }),
    AcknowledgedOrder: ({ billTo, customer, lines, orderId, shipTo, total }, { letter }) =>
      Result.succeed({ orderId, customer, shipTo, billTo, lines, total, letter }),
  })
  .emits(({ billTo, customer, letter, lines, orderId, shipTo, total }) => [
    ...letter === 'sent' ? [Order.AcknowledgmentSent.make({ orderId, email: customer.email })] : [],
    Order.OrderPlaced.make({ orderId, shipTo, lines, total }),
    ...total > 0 ? [Order.BillableOrderPlaced.make({ orderId, billTo, total })] : [],
  ])
  .gather({
    ValidatedOrder: ({ billTo, lines, shipTo }) =>
      Shop.use((shop) =>
        Effect.all({
          shipToExists: shop.addressExists(shipTo),
          billToExists: shop.addressExists(billTo),
          known: shop.knownProducts(lines.map(({ product }) => product)),
        })
      ),
    PricedOrder: ({ lines }) =>
      Shop.use((shop) => Effect.map(shop.prices(lines.map(({ item }) => item.code)), (prices) => ({ prices }))),
    AcknowledgedOrder: ({ customer }) =>
      Shop.use((shop) => Effect.map(shop.sendLetter(customer.email), (letter) => ({ letter }))),
  })

export const orderTaking = Domain.make({
  name: 'OrderTaking',
  asks: [Order.PlaceOrder],
  parts: [placeOrder],
}).when(() => ({
  OrderPlaced: Domain.publish,
  BillableOrderPlaced: Domain.publish,
  AcknowledgmentSent: Domain.publish,
}))
