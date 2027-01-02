import * as Arr from 'effect/Array'
import * as HashMap from 'effect/HashMap'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import type { Move } from '../Store.js'
import * as SaveRule from './save-rule.js'

interface Named {
  readonly id: string
}

interface Saving<Cause extends Named> extends Named {
  readonly writes: ReadonlyArray<{ readonly version: number }>
  readonly causes: ReadonlyArray<Cause>
}

/**
 * Every id a save names. A store shows the rule its rows with these ids and nothing else.
 *
 * @internal
 */
export const idsOf = ({ causes, id }: Saving<Named>): Arr.NonEmptyReadonlyArray<string> =>
  Arr.dedupe([id, ...causes.map((cause) => cause.id)] as const)

/**
 * Asks the proved rule about a save. The answer is the commands that wait afterwards, out of those the save names.
 *
 * @internal
 */
export const settle = <Cause extends Named>(
  { batch, rows, versions }: {
    readonly batch: Saving<Cause>
    readonly rows: SaveRule.Rows
    readonly versions: ReadonlyArray<number>
  },
): ReadonlyArray<Cause & { readonly tries: number }> | 'Stale' | 'Clash' => {
  const kept = SaveRule.settle({
    rows,
    id: batch.id,
    versions: Arr.zipWith(batch.writes, versions, (write, now) => ({ read: write.version, now })),
    causes: batch.causes.map(({ id }) => id),
  })
  if (Predicate.isString(kept)) return kept
  const tries = HashMap.fromIterable(kept.waiting.map((turn) => [turn.id, turn.tries]))
  return Arr.getSomes(
    batch.causes.map((cause) => Option.map(HashMap.get(tries, cause.id), (n) => ({ ...cause, tries: n }))),
  )
}

/**
 * Asks the proved rule whether a worker may take a waiting command.
 *
 * @internal
 */
export const mayTake = (
  { move: { id, seen, turn }, rows }: { readonly move: Move; readonly rows: SaveRule.Rows },
): boolean => !Predicate.isString(SaveRule.take({ rows, id, seen, next: turn.tries }))
