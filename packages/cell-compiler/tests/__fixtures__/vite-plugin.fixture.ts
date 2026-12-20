import { Schema } from 'effect'

export class ViteTestError extends Schema.TaggedError<ViteTestError, { readonly brand: unique symbol }>()(
  'ViteTestError',
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Unknown),
  },
) {}
