import { Process } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))
const Cents = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const PlaceOrder = Schema.TaggedStruct('PlaceOrder', { quantity: Schema.Finite })

export const Validated = Process.stage(Schema.TaggedStruct('Validated', { quantity: Quantity }))
export const Priced = Process.stage(Schema.TaggedStruct('Priced', { quantity: Quantity, total: Cents }))
  .needs(Schema.Struct({ each: Cents }))

export class OrderPlaced extends Schema.TaggedClass<OrderPlaced, { readonly brand: unique symbol }>()('OrderPlaced', {
  total: Cents,
}) {}
export class NeverDeclared
  extends Schema.TaggedClass<NeverDeclared, { readonly brand: unique symbol }>()('NeverDeclared', {})
{}
export class InvalidOrder
  extends Schema.TaggedError<InvalidOrder, { readonly brand: unique symbol }>()('InvalidOrder', {})
{}
export class NoPrice extends Schema.TaggedError<NoPrice, { readonly brand: unique symbol }>()('NoPrice', {}) {}
export class Undeclared extends Schema.TaggedError<Undeclared, { readonly brand: unique symbol }>()('Undeclared', {}) {}
export class Offline extends Schema.TaggedError<Offline, { readonly brand: unique symbol }>()('Offline', {}) {}

export class Prices extends Context.Service<Prices, {
  readonly each: Effect.Effect<number, NoPrice | Offline>
}>()('@systemfsoftware/effect-machine/test-types/samples/Order.fixture/Prices') {}

export const order = Process.make({
  name: 'PlaceOrder',
  command: PlaceOrder,
  stages: [Validated, Priced],
  events: [OrderPlaced],
  errors: [InvalidOrder, NoPrice],
})

const validate = ({ quantity }: typeof PlaceOrder.Type) =>
  quantity > 0 ? Result.succeed({ quantity }) : Result.fail(InvalidOrder.make({}))

const price = ({ quantity }: Process.Of<typeof Validated>, { each }: { readonly each: number }) =>
  Result.succeed({ quantity, total: quantity * each })

const priceTheCommand = ({ quantity }: typeof PlaceOrder.Type, { each }: { readonly each: number }) =>
  Result.succeed({ quantity, total: quantity * each })

const priceWithoutAsking = ({ quantity }: Process.Of<typeof Validated>) => Result.succeed({ quantity, total: 0 })

export const placed = ({ total }: Process.Of<typeof Priced>) => [OrderPlaced.make({ total })]

const askedPrice = Effect.flatMap(Prices, ({ each }) => Effect.map(each, (cents) => ({ each: cents })))
export const asked = { Priced: () => askedPrice }
export const free = { Priced: () => Effect.succeed({ each: 0 }) }

export const whole = { Validated: validate, Priced: price }
export const skipsValidation = { Priced: price }
export const pricesTheCommand = { Validated: validate, Priced: priceTheCommand }
export const pricesWithoutAsking = { Validated: validate, Priced: priceWithoutAsking }
export const pricesWithoutLooking = {
  Validated: validate,
  Priced: ({ quantity }: Process.Of<typeof Validated>, facts: object) =>
    Result.succeed({ quantity, total: Object.keys(facts).length }),
}

export const steps = order.steps(whole)
export const emitting = steps.emits(placed)
export const placeOrder = emitting.gather(asked)

export const Shipped = Process.stage(Schema.TaggedStruct('Shipped', { total: Cents }))
export class WasShipped extends Schema.TaggedClass<WasShipped, { readonly brand: unique symbol }>()('WasShipped', {}) {}
export class TooCheap extends Schema.TaggedError<TooCheap, { readonly brand: unique symbol }>()('TooCheap', {}) {}

export const ship = Process.make({
  name: 'Ship',
  command: Priced.schema,
  stages: [Shipped],
  events: [WasShipped],
  errors: [TooCheap],
})
  .steps({ Shipped: ({ total }) => total > 0 ? Result.succeed({ total }) : Result.fail(TooCheap.make({})) })
  .emits(() => [WasShipped.make({})])
  .gather({})

export const placeAndShip = placeOrder.andThen(ship)
