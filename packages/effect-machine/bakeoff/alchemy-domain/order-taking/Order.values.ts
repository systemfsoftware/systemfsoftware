import * as Schema from 'effect/Schema'

export const OrderId = Schema.String.pipe(Schema.brand('OrderId'))

export const Price = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))
export const Amount = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }))
export const Prices = Schema.Struct({ widget: Schema.NullOr(Price), gizmo: Schema.NullOr(Price) })
export const Unknown = Schema.NullOr(Schema.Literals(['shipTo', 'billTo', 'product']))
export const Letter = Schema.Literals(['sent', 'not sent'])

const Text = Schema.NonEmptyString.check(Schema.isMaxLength(50))

export const TypedLine = Schema.Struct({
  lineId: Text,
  kind: Schema.Literals(['widget', 'gizmo']),
  product: Text,
  quantity: Schema.Int,
})

export const Address = Schema.Struct({
  line1: Text,
  city: Text,
  zip: Text,
})
export const Item = Schema.Union([
  Schema.TaggedStruct('Widget', {
    code: Text,
    units: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  }),
  Schema.TaggedStruct('Gizmo', {
    code: Text,
    hundredths: Schema.Int.check(Schema.isBetween({ minimum: 5, maximum: 10_000 })),
  }),
])
export const ValidLine = Schema.Struct({ lineId: Text, item: Item })
export const PricedLine = Schema.Struct({ lineId: Text, item: Item, price: Price })

export const costOf = (item: typeof Item.Type, each: number) =>
  item._tag === 'Widget' ? item.units * each : item.hundredths * each

export const Name = Text
export const Email = Text
