import * as Schema from 'effect/Schema'

const Litres = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 }))

export const Empty = Schema.TaggedStruct('Empty', {})
export const Filling = Schema.TaggedStruct('Filling', { litres: Litres, capacity: Litres }).check(
  Schema.makeFilter(({ capacity, litres }) => litres <= capacity || 'holds more than its capacity', {
    arbitrary: { residual: true },
  }),
)
export const Sealed = Schema.TaggedStruct('Sealed', {})

export const Pour = Schema.TaggedStruct('Pour', { litres: Schema.Int })
export const Seal = Schema.TaggedStruct('Seal', {})
export const TankCommand = Schema.Union([Pour, Seal])

export class Poured extends Schema.TaggedClass<Poured, { readonly brand: unique symbol }>()('Poured', {
  litres: Schema.Int,
}) {}
export class WasSealed extends Schema.TaggedClass<WasSealed, { readonly brand: unique symbol }>()('WasSealed', {}) {}
export class TankSealed extends Schema.TaggedError<TankSealed, { readonly brand: unique symbol }>()('TankSealed', {}) {}
