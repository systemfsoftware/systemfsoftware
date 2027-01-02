import * as Schema from 'effect/Schema'

const Id = Schema.NonEmptyString
const Cents = Schema.Int.check(Schema.isGreaterThan(0))
const Balance = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const Shut = Schema.TaggedStruct('Shut', {})
export const Open = Schema.TaggedStruct('Open', { cents: Balance })
export const Blank = Schema.TaggedStruct('Blank', {})
export const Printed = Schema.TaggedStruct('Printed', { cents: Cents })

export const OpenTill = Schema.TaggedStruct('OpenTill', { till: Id })
export const PayIn = Schema.TaggedStruct('PayIn', { till: Id, cents: Cents })
export const PayOut = Schema.TaggedStruct('PayOut', { till: Id, slip: Id, cents: Cents })
export const Print = Schema.TaggedStruct('Print', { slip: Id, cents: Cents })

export const WasOpened = Schema.TaggedStruct('WasOpened', {})
export const WasPaidIn = Schema.TaggedStruct('WasPaidIn', { cents: Cents })
export const WasPaidOut = Schema.TaggedStruct('WasPaidOut', { slip: Id, cents: Cents })
export const WasPrinted = Schema.TaggedStruct('WasPrinted', { cents: Cents })

export const IsShut = Schema.TaggedStruct('IsShut', {})
export const IsOpen = Schema.TaggedStruct('IsOpen', {})
export const TooLittle = Schema.TaggedStruct('TooLittle', {})
export const NeedsManager = Schema.TaggedStruct('NeedsManager', {})
