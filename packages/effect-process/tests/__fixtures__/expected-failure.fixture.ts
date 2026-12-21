import { Schema } from 'effect'

export class ExpectedFailure extends Schema.TaggedError<ExpectedFailure, { readonly brand: unique symbol }>(
  '@systemfsoftware/effect-process/test/ExpectedFailure',
)('ExpectedFailure', { message: Schema.String }) {}
