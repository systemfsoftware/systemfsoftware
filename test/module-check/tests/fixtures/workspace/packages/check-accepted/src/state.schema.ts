import { Schema } from 'effect'

class Open extends Schema.TaggedClass<Open, { readonly brand: unique symbol }>()('Open', {
  at: Schema.Number,
}) {}
class Settled extends Schema.TaggedClass<Settled, { readonly brand: unique symbol }>()('Settled', {
  count: Schema.Int,
}) {}
class Cancelled extends Schema.TaggedClass<Cancelled, { readonly brand: unique symbol }>()('Cancelled', {}) {}

export const State = Schema.Union([Open, Settled, Cancelled])
