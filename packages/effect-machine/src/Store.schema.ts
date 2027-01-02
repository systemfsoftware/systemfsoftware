import * as Schema from 'effect/Schema'

export class Unavailable extends Schema.TaggedError<Unavailable, { readonly brand: unique symbol }>()(
  'StoreUnavailable',
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return 'the store did not answer'
  }
}

export class ReusedId extends Schema.TaggedError<ReusedId, { readonly brand: unique symbol }>()(
  'ReusedId',
  { id: Schema.String },
) {
  override get message(): string {
    return `the id ${this.id} already belongs to another command; give each command its own id`
  }
}

export class Unreadable extends Schema.TaggedError<Unreadable, { readonly brand: unique symbol }>()(
  'Unreadable',
  { id: Schema.String, issue: Schema.String },
) {
  override get message(): string {
    return `what is saved for ${this.id} does not fit this code: ${this.issue}`
  }
}
