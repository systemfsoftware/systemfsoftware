import type * as Option from 'effect/Option'
import type * as Result from 'effect/Result'
import type * as Schema from 'effect/Schema'
import type { RecordName, Row } from './Handling.js'
import type { IllegalState } from './Lifecycle.schema.js'
import type { Tagged, TaggedSchema } from './TaggedData.js'

export const KeepingTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Keeping')

/** One saved record, and how its state is read from a row and written to one. */
export interface Kept {
  readonly name: RecordName
  readonly read: (row: Option.Option<Row>) => Result.Result<Tagged, IllegalState>
  readonly write: (state: Tagged) => Result.Result<Schema.Json, IllegalState>
}

export interface Keeping {
  readonly errors: ReadonlyArray<TaggedSchema>
  readonly recordFor: (command: Tagged) => Kept
  readonly decide: (
    state: Tagged,
    command: Tagged,
  ) => Result.Result<{ readonly state: Tagged; readonly events: ReadonlyArray<Tagged> }, Tagged>
}
