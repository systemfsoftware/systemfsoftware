import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Equal from 'effect/Equal'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import type { Handling } from '../Handling.js'
import type { Kept } from '../Keeping.js'
import { IllegalState } from '../Lifecycle.schema.js'
import type { Tagged } from '../TaggedData.js'

/** @internal */
export interface Decided<States> {
  readonly states: States
  readonly events: ReadonlyArray<Tagged>
}

const isIllegal = Schema.is(IllegalState)

/**
 * Reads the records, decides, and answers with one write for each record. A refusal writes nothing.
 *
 * @internal
 */
export const decidedOver = (
  { decide, records }: {
    readonly records: ReadonlyArray<Kept>
    readonly decide: (states: ReadonlyArray<Tagged>) => Result.Result<Decided<ReadonlyArray<Tagged>>, Tagged>
  },
): Handling<IllegalState, never>['run'] =>
(readRow) =>
  Effect.gen(function*() {
    const found = yield* Effect.forEach(records, (kept) =>
      Effect.flatMap(readRow(kept.name), (row) =>
        Effect.map(Effect.fromResult(kept.read(row)), (state) => ({
          kept,
          state,
          version: Option.match(row, {
            onNone: () =>
              0,
            onSome: ({ version }) => version,
          }),
        }))))
    const decided = decide(found.map(({ state }) =>
      state
    ))
    if (Result.isFailure(decided)) {
      const refusal = decided.failure
      return isIllegal(refusal) ? yield* refusal : { answer: { _tag: 'Refused' as const, refusal }, writes: [] }
    }
    const settled = Arr.zipWith(found, decided.success.states, ({ kept, version }, state) => ({ kept, version, state }))
    const writes = yield* Effect.forEach(
      Arr.dedupeWith(settled, (one, other) => Equal.equals(one.kept.name, other.kept.name)),
      ({ kept, state: next, version }) =>
        Effect.map(Effect.fromResult(kept.write(next)), (state) => ({ ...kept.name, version, state })),
    )
    return { answer: { _tag: 'Accepted' as const, events: decided.success.events }, writes }
  })
