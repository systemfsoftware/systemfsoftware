import type * as DateTime from 'effect/DateTime'
import type * as Option from 'effect/Option'
import type * as Result from 'effect/Result'
import type * as Schema from 'effect/Schema'
import type { RecordName, Row } from './Handling.js'
import type { IllegalState } from './Lifecycle.schema.js'
import type { FactsSchema } from './Process.js'
import type { Tagged, TaggedSchema } from './TaggedData.js'

export const KeepingTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Keeping')

/** When a command is decided. A decision takes it as input, so that it stays pure. */
export interface Moment {
  readonly now: DateTime.Utc
}

/** One saved record, and how its state is read from a row and written to one. */
export interface Kept {
  readonly name: RecordName
  readonly read: (row: Option.Option<Row>) => Result.Result<Tagged, IllegalState>
  readonly write: (state: Tagged) => Result.Result<Schema.Json, IllegalState>
}

export const OutlineTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Outline')

/** What a part keeps and may answer, for a check that looks at it from outside. */
export interface Outline {
  readonly keeps: ReadonlyArray<
    {
      readonly record: string
      readonly lifecycle: object
      readonly commands: ReadonlyArray<TaggedSchema>
      readonly keeping: Keeping
    }
  >
  readonly commands: ReadonlyArray<TaggedSchema>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ReadonlyArray<TaggedSchema>
  readonly hears: ReadonlyArray<{ readonly stage: object; readonly facts: FactsSchema }>
}

export interface Keeping {
  readonly errors: ReadonlyArray<TaggedSchema>
  readonly restore: (stored: Schema.Json) => Result.Result<Tagged, IllegalState>
  readonly recordFor: (command: Tagged) => Kept
  readonly decide: (
    state: Tagged,
    command: Tagged,
    moment: Moment,
  ) => Result.Result<{ readonly state: Tagged; readonly events: ReadonlyArray<Tagged> }, Tagged>
}
