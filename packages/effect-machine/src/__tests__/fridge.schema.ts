import * as Schema from 'effect/Schema'

export const Measuring = Schema.TaggedStruct('Measuring', { fridge: Schema.String })
export const Resting = Schema.TaggedStruct('Resting', { fridge: Schema.String })

export const Measured = Schema.TaggedStruct('Measured', { celsius: Schema.Finite })

export class Judge extends Schema.TaggedClass<Judge, { readonly brand: unique symbol }>()('Judge', {
  celsius: Schema.Finite,
}) {}
export class Cool extends Schema.TaggedClass<Cool, { readonly brand: unique symbol }>()('Cool', {
  celsius: Schema.Finite,
}) {}
export class TooWarm extends Schema.TaggedClass<TooWarm, { readonly brand: unique symbol }>()('TooWarm', {
  degreesOver: Schema.Finite,
}) {}
