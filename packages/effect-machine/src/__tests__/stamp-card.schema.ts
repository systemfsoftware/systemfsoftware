import * as Schema from 'effect/Schema'

export const Fresh = Schema.TaggedStruct('Fresh', {})
export const Started = Schema.TaggedStruct('Started', { day: Schema.String, stamps: Schema.Int })
export const Visit = Schema.TaggedStruct('Visit', { card: Schema.NonEmptyString })
export const WasStamped = Schema.TaggedStruct('WasStamped', { day: Schema.String })
export const AlreadyToday = Schema.TaggedStruct('AlreadyToday', {})
