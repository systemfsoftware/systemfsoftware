import * as Schema from 'effect/Schema'

export const Kind = Schema.Literals([
  'limit',
  'permission',
  'order-of-events',
  'race',
  'lost-or-doubled',
  'missing-case',
  'wrong-amount',
  'outside-answer',
])

const DomainName = Schema.Literals(['bank', 'order-taking'])

export const KnownBugs = Schema.fromJsonString(Schema.Struct({
  bugs: Schema.Array(Schema.Struct({
    id: Schema.String,
    domain: DomainName,
    rule: Schema.String,
    bug: Schema.String,
  })),
}))

const Level = Schema.Literals(['typing', 'check', 'never', 'inconclusive', 'broken run', 'cannot be written'])
export type Level = typeof Level.Type

export const Answers = Schema.fromJsonString(Schema.Struct({
  asked: Schema.String,
  answers: Schema.Array(Schema.Struct({
    id: Schema.String,
    level: Level,
    said: Schema.String,
    seconds: Schema.Finite,
  })),
}))

export const UnseenBugs = Schema.fromJsonString(Schema.Array(Schema.Struct({
  id: Schema.String,
  domain: DomainName,
  kind: Kind,
  title: Schema.String,
  now: Schema.String,
  right: Schema.String,
  seen_when: Schema.String,
  promise: Schema.String,
})))

export const TsConfig = Schema.fromJsonString(
  Schema.Struct({ extends: Schema.String, include: Schema.Array(Schema.String) }),
)

export class PlantDoesNotFit
  extends Schema.TaggedError<PlantDoesNotFit, { readonly brand: unique symbol }>()('PlantDoesNotFit', {
    id: Schema.String,
    file: Schema.String,
    times: Schema.Int,
  })
{
  override get message(): string {
    return `${this.id}: ${this.file} holds the text to change ${this.times} times, not once`
  }
}

export class ContestBroken
  extends Schema.TaggedError<ContestBroken, { readonly brand: unique symbol }>()('ContestBroken', {
    reasons: Schema.Array(Schema.String),
  })
{
  override get message(): string {
    return this.reasons.join('\n')
  }
}
