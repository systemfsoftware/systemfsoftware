import * as Domain from '@alchemy.run/domain'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Schema from 'effect/Schema'
import {
  AcknowledgeOrder,
  Order,
  OrderPriced,
  OrderReceived,
  OrderValidated,
  PriceOrder,
  ValidateOrder,
} from './Order.aggregate.ts'
import { Address, Letter, Prices, Unknown } from './Order.values.ts'

export class Shop extends Domain.ExternalSystem('Shop', {
  check: {
    args: { shipTo: Address, billTo: Address, products: Schema.Array(Schema.String) },
    success: {
      unknown: Unknown,
    },
  },
  prices: {
    args: { products: Schema.Array(Schema.String) },
    success: { prices: Prices },
  },
  sendLetter: { args: { email: Schema.String }, success: { letter: Letter } },
}) {}

export class Validation extends Domain.Policy('Validation', { from: Order, on: [OrderReceived] }) {}
export const ValidationLive = Validation.toLayer(
  Effect.gen(function*() {
    const shop = yield* Shop
    const orders = yield* Order
    return Effect.fn(function*({ source, event }) {
      const facts = yield* shop.check({
        shipTo: event.shipTo,
        billTo: event.billTo,
        products: event.lines.map((line) => line.product),
      })
      yield* orders.send(
        new ValidateOrder({
          orderId: source.id,
          unknown: facts.unknown,
        }),
      )
    })
  }),
)

export class Pricing extends Domain.Policy('Pricing', { from: Order, on: [OrderValidated] }) {}
export const PricingLive = Pricing.toLayer(
  Effect.gen(function*() {
    const shop = yield* Shop
    const orders = yield* Order
    return Effect.fn(function*({ source, event }) {
      const { prices } = yield* shop.prices({ products: event.lines.map((line) => line.item.code) })
      yield* orders.send(new PriceOrder({ orderId: source.id, prices }))
    })
  }),
)

export class Acknowledging extends Domain.Policy('Acknowledging', { from: Order, on: [OrderPriced] }) {}
export const AcknowledgingLive = Acknowledging.toLayer(
  Effect.gen(function*() {
    const shop = yield* Shop
    const orders = yield* Order
    return Effect.fn(function*({ source, event }) {
      const { letter } = yield* shop.sendLetter({ email: event.email })
      yield* orders.send(new AcknowledgeOrder({ orderId: source.id, letter }))
    })
  }),
)

export class OrderTaking extends Domain.Model('OrderTaking', {
  aggregates: [Order],
  policies: [Validation, Pricing, Acknowledging],
}) {}

export const OrderTakingHandlers = Layer.mergeAll(ValidationLive, PricingLive, AcknowledgingLive)

export class OrderApi extends Domain.Api('OrderApi', {
  model: OrderTaking,
  commands: ['PlaceOrder'],
  views: [],
  streams: [],
}) {}
