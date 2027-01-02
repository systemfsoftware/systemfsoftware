import * as Arr from 'effect/Array'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Equal from 'effect/Equal'
import * as HashMap from 'effect/HashMap'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import type { Handling, RecordName } from '../Handling.js'
import type { Kept, Moment } from '../Keeping.js'
import { IllegalState } from '../Lifecycle.schema.js'
import type { Tagged } from '../TaggedData.js'

/** @internal */
export type States = HashMap.HashMap<RecordName, Tagged>

/** @internal */
export interface Decided {
  readonly states: States
  readonly events: ReadonlyArray<Tagged>
}

const isIllegal = Schema.is(IllegalState)

/**
 * Reads each record once, decides, and answers with one write for each record. A refusal writes nothing.
 *
 * @internal
 */
export const decidedOver = (
  { decide, records }: {
    readonly records: ReadonlyArray<Kept>
    readonly decide: (states: States, moment: Moment) => Result.Result<Decided, Tagged>
  },
): Handling<IllegalState, never>['run'] =>
(readRow) =>
  Effect.gen(function*() {
    const found = yield* Effect.forEach(
      Arr.dedupeWith(records, (one, other) => Equal.equals(one.name, other.name)),
      (kept) =>
        Effect.flatMap(readRow(kept.name), (row) =>
          Effect.map(Effect.fromResult(kept.read(row)), (state) => ({
            kept,
            state,
            version: Option.match(row, { onNone: () => 0, onSome: ({ version }) => version }),
          }))),
    )
    const decided = decide(
      HashMap.fromIterable(found.map(({ kept, state }) => [kept.name, state])),
      { now: yield* DateTime.now },
    )
    if (Result.isFailure(decided)) {
      const refusal = decided.failure
      return isIllegal(refusal) ? yield* refusal : { answer: { _tag: 'Refused' as const, refusal }, writes: [] }
    }
    const writes = yield* Effect.forEach(
      found,
      ({ kept, state: before, version }) =>
        Effect.map(
          Effect.fromResult(
            kept.write(Option.getOrElse(HashMap.get(decided.success.states, kept.name), () => before)),
          ),
          (state) => ({ ...kept.name, version, state }),
        ),
    )
    return { answer: { _tag: 'Accepted' as const, events: decided.success.events }, writes }
  })
