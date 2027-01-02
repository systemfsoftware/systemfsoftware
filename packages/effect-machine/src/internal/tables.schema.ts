import * as Schema from 'effect/Schema'
import { Name } from './name-text.schema.js'

const Stored = Schema.fromJsonString(Schema.Json)

/** @internal */
export const Found = Schema.Array(
  Schema.Struct({
    kind: Schema.Literals(['answered', 'waiting', 'version']),
    name: Schema.String,
    count: Schema.Finite,
  }),
)

/** @internal */
export type Found = typeof Found.Type

/** @internal */
export const AnsweredRows = Schema.Array(Schema.Struct({ asked: Stored, answer: Stored }))

/** @internal */
export const RecordRows = Schema.Array(Schema.Struct({ version: Schema.Finite, state: Stored }))

const StoredTrail = Schema.fromJsonString(Schema.Struct({
  asked: Schema.Json,
  answer: Schema.Json,
  at: Schema.Finite,
  refusals: Schema.Array(Schema.Struct({ answer: Schema.Json, at: Schema.Finite })),
}))

/**
 * A save with its data as text, the way the tables hold it.
 *
 * @internal
 */
export const Save = Schema.Struct({
  id: Name,
  asked: Stored,
  answer: Stored,
  writes: Schema.Array(
    Schema.Struct({ record: Name, key: Name, version: Schema.Finite, state: Stored }),
  ),
  causes: Schema.Array(Schema.Struct({
    id: Name,
    until: Schema.Union([
      Schema.TaggedStruct('At', { time: Schema.Finite }),
      Schema.TaggedStruct('AskedFor', {}),
    ]),
    command: Stored,
    trail: StoredTrail,
  })),
})

/** @internal */
export type Save = typeof Save.Encoded

/** @internal */
export const WaitingRows = Schema.Array(Schema.Struct({
  id: Name,
  tries: Schema.Finite,
  due: Schema.NullOr(Schema.Finite),
  command: Stored,
  trail: StoredTrail,
}))

/** @internal */
export const DueRows = Schema.Array(Schema.Struct({ due: Schema.NullOr(Schema.Finite) }))
