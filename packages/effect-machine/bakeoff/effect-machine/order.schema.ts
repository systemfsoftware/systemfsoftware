import * as Schema from 'effect/Schema'

export const Short = Schema.NonEmptyString.check(Schema.isMaxLength(50)).pipe(Schema.brand('Short'))
const Email = Schema.String.check(Schema.isPattern(/^[^@]+@[^@]+$/)).pipe(Schema.brand('Email'))
const Zip = Schema.String.check(Schema.isPattern(/^\d{5}$/)).pipe(Schema.brand('Zip'))
export const WidgetCode = Schema.String.check(Schema.isPattern(/^W\d{4}$/)).pipe(Schema.brand('WidgetCode'))
export const GizmoCode = Schema.String.check(Schema.isPattern(/^G\d{3}$/)).pipe(Schema.brand('GizmoCode'))
export const Units = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })).pipe(Schema.brand('Units'))
export const Hundredths = Schema.Int.check(Schema.isBetween({ minimum: 5, maximum: 10_000 })).pipe(
  Schema.brand('HundredthsOfAKilogram'),
)

export const Price = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 })).pipe(
  Schema.brand('PriceInCents'),
)
export const Amount = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })).pipe(
  Schema.brand('AmountInCents'),
)

export const Item = Schema.Union([
  Schema.TaggedStruct('Widget', { code: WidgetCode, units: Units }),
  Schema.TaggedStruct('Gizmo', { code: GizmoCode, hundredths: Hundredths }),
])
export const Address = Schema.Struct({ line1: Short, line2: Schema.NullOr(Short), city: Short, zip: Zip })
export const Customer = Schema.Struct({ first: Short, last: Short, email: Email })
export const ValidLine = Schema.Struct({ lineId: Short, item: Item })
export const PricedLine = Schema.Struct({ lineId: Short, item: Item, price: Price })

export const TypedAddress = Schema.Struct({
  line1: Schema.String,
  line2: Schema.String,
  city: Schema.String,
  zip: Schema.String,
})
export const TypedLine = Schema.Struct({ lineId: Schema.String, product: Schema.String, quantity: Schema.Finite })

export const PlaceOrder = Schema.TaggedStruct('PlaceOrder', {
  orderId: Schema.String,
  first: Schema.String,
  last: Schema.String,
  email: Schema.String,
  shipTo: TypedAddress,
  billTo: TypedAddress,
  lines: Schema.Array(TypedLine),
})

export const Checked = Schema.Struct({
  shipToExists: Schema.Boolean,
  billToExists: Schema.Boolean,
  known: Schema.Array(Schema.String),
})
export const Priced = Schema.Struct({ prices: Schema.Record(Schema.String, Price) })
export const Told = Schema.Struct({ letter: Schema.Literals(['sent', 'not sent']) })

export const ValidatedOrder = Schema.TaggedStruct('ValidatedOrder', {
  orderId: Short,
  customer: Customer,
  shipTo: Address,
  billTo: Address,
  lines: Schema.Array(ValidLine),
})
export const PricedOrder = Schema.TaggedStruct('PricedOrder', {
  orderId: Short,
  customer: Customer,
  shipTo: Address,
  billTo: Address,
  lines: Schema.Array(PricedLine),
  total: Amount,
})
export const AcknowledgedOrder = Schema.TaggedStruct('AcknowledgedOrder', {
  orderId: Short,
  customer: Customer,
  shipTo: Address,
  billTo: Address,
  lines: Schema.Array(PricedLine),
  total: Amount,
  letter: Schema.Literals(['sent', 'not sent']),
})

export const OrderPlaced = Schema.TaggedStruct('OrderPlaced', {
  orderId: Short,
  shipTo: Address,
  lines: Schema.Array(PricedLine),
  total: Amount,
})
export const BillableOrderPlaced = Schema.TaggedStruct('BillableOrderPlaced', {
  orderId: Short,
  billTo: Address,
  total: Amount,
})
export const AcknowledgmentSent = Schema.TaggedStruct('AcknowledgmentSent', { orderId: Short, email: Email })
export const Event = Schema.Union([OrderPlaced, BillableOrderPlaced, AcknowledgmentSent])

export class Malformed
  extends Schema.TaggedError<Malformed, { readonly brand: unique symbol }>()('Malformed', { field: Schema.String })
{}
export class NoSuchShippingAddress
  extends Schema.TaggedError<NoSuchShippingAddress, { readonly brand: unique symbol }>()('NoSuchShippingAddress', {})
{}
export class NoSuchBillingAddress
  extends Schema.TaggedError<NoSuchBillingAddress, { readonly brand: unique symbol }>()('NoSuchBillingAddress', {})
{}
export class NoSuchProduct
  extends Schema.TaggedError<NoSuchProduct, { readonly brand: unique symbol }>()('NoSuchProduct', {
    product: Schema.String,
  })
{}
export class QuantityOutOfRange
  extends Schema.TaggedError<QuantityOutOfRange, { readonly brand: unique symbol }>()('QuantityOutOfRange', {
    quantity: Schema.Finite,
  })
{}
export class NoPrice
  extends Schema.TaggedError<NoPrice, { readonly brand: unique symbol }>()('NoPrice', { product: Schema.String })
{}
export class LineTooExpensive
  extends Schema.TaggedError<LineTooExpensive, { readonly brand: unique symbol }>()('LineTooExpensive', {
    cents: Schema.Finite,
  })
{}
export class OrderTooExpensive
  extends Schema.TaggedError<OrderTooExpensive, { readonly brand: unique symbol }>()('OrderTooExpensive', {
    cents: Schema.Finite,
  })
{}
