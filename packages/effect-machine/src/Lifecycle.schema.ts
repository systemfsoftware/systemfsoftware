import * as Schema from 'effect/Schema'

export class IllegalState extends Schema.TaggedError<IllegalState, { readonly brand: unique symbol }>()(
  'IllegalState',
  { lifecycle: Schema.String, issue: Schema.String },
) {
  override get message(): string {
    return `${this.lifecycle} may not hold this state: ${this.issue}`
  }
}
