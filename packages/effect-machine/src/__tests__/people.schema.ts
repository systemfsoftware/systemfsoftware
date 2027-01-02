import * as Schema from 'effect/Schema'

const Id = Schema.NonEmptyString

export const Unknown = Schema.TaggedStruct('Unknown', {})
export const Registered = Schema.TaggedStruct('Registered', { username: Id })
export const Free = Schema.TaggedStruct('Free', {})
export const Held = Schema.TaggedStruct('Held', { by: Id })

export const Enroll = Schema.TaggedStruct('Enroll', { customerId: Id, username: Id })
export const Rename = Schema.TaggedStruct('Rename', { customerId: Id, to: Id })
export const Claim = Schema.TaggedStruct('Claim', { username: Id, customerId: Id })
export const Release = Schema.TaggedStruct('Release', { username: Id })
export const Register = Schema.TaggedStruct('Register', { customerId: Id, username: Id })
export const ChangeName = Schema.TaggedStruct('ChangeName', { customerId: Id, from: Id, to: Id })

export const WasEnrolled = Schema.TaggedStruct('WasEnrolled', { username: Id })
export const WasRenamed = Schema.TaggedStruct('WasRenamed', { to: Id })
export const WasClaimed = Schema.TaggedStruct('WasClaimed', { by: Id })
export const WasReleased = Schema.TaggedStruct('WasReleased', {})

export const AlreadyRegistered = Schema.TaggedStruct('AlreadyRegistered', {})
export const NotRegistered = Schema.TaggedStruct('NotRegistered', {})
export const NameTaken = Schema.TaggedStruct('NameTaken', {})
