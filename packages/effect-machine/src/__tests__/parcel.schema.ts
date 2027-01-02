import * as Schema from 'effect/Schema'

const Grams = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))
const Cents = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const Send = Schema.TaggedStruct('Send', { grams: Schema.Finite })
export const Weighed = Schema.TaggedStruct('Weighed', { grams: Grams })
export const Stamped = Schema.TaggedStruct('Stamped', { grams: Grams, postage: Cents })
export const Rate = Schema.Struct({ centsPerGram: Cents })
export const Tariff = Schema.Struct({
  centsPerGram: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
})
export const Delivered = Schema.TaggedStruct('Delivered', { postage: Cents })

export class WasStamped extends Schema.TaggedClass<WasStamped, { readonly brand: unique symbol }>()('WasStamped', {
  postage: Cents,
}) {}
export class WasDelivered
  extends Schema.TaggedClass<WasDelivered, { readonly brand: unique symbol }>()('WasDelivered', {})
{}
export class Weightless extends Schema.TaggedError<Weightless, { readonly brand: unique symbol }>()('Weightless', {}) {}
export class NobodyHome extends Schema.TaggedError<NobodyHome, { readonly brand: unique symbol }>()('NobodyHome', {}) {}
