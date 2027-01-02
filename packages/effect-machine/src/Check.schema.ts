import * as Schema from 'effect/Schema'

/** A sequence of commands on the real code that breaks the domain, shortest first found. */
export class Broken extends Schema.TaggedError<Broken, { readonly brand: unique symbol }>()(
  'Broken',
  { rule: Schema.String, issue: Schema.String, seed: Schema.String, story: Schema.Array(Schema.String) },
) {
  override get message(): string {
    return [
      `${this.rule}: ${this.issue}`,
      ...this.story.map((line, at) => `  ${at + 1}. ${line}`),
      `  seed "${this.seed}"`,
    ]
      .join('\n')
  }
}

/** Events and refusals that are declared and that no sequence of commands brought about. */
export class NeverHappened extends Schema.TaggedError<NeverHappened, { readonly brand: unique symbol }>()(
  'NeverHappened',
  { tags: Schema.Array(Schema.String), runs: Schema.Int },
) {
  override get message(): string {
    return `${this.tags.join(', ')}: declared, and not seen in ${this.runs} runs`
  }
}
