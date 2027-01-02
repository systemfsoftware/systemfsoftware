import * as Schema from 'effect/Schema'

const Id = Schema.String
const Cents = Schema.Int.check(Schema.isGreaterThan(0))

export const OpenForm = Schema.Struct({ id: Id, till: Id })
export const PayInForm = Schema.Struct({ id: Id, till: Id, cents: Cents })
export const PayOutForm = Schema.Struct({ id: Id, till: Id, slip: Id, cents: Cents })
export const Happened = Schema.Struct({ events: Schema.Int })
