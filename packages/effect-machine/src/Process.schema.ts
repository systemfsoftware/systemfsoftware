import * as Schema from 'effect/Schema'

export const NoFacts = Schema.Struct({})

export class IllegalStage extends Schema.TaggedError<IllegalStage, { readonly brand: unique symbol }>()(
  'IllegalStage',
  { process: Schema.String, stage: Schema.String, issue: Schema.String },
) {
  override get message(): string {
    return `${this.process} may not reach ${this.stage}: ${this.issue}`
  }
}
