import { Schema } from 'effect'

export const IdempotencyKey = Schema.NonEmptyString.pipe(Schema.brand('effect-machine/IdempotencyKey'))
export type IdempotencyKey = typeof IdempotencyKey.Type
