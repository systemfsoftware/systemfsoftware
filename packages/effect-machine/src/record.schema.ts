import * as Schema from 'effect/Schema'

export class IllegalState extends Schema.TaggedError<IllegalState, { readonly brand: unique symbol }>()(
  'IllegalState',
  { record: Schema.String, issue: Schema.String },
) {
  override get message(): string {
    return `${this.record} may not hold this state: ${this.issue}`
  }
}
