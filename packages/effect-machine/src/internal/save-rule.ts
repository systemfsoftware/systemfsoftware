import * as Match from 'effect/Match'
import core from '../save-rule/Core.bend'
import type { Held, List, Outcome } from '../save-rule/Core.bend'

interface Tried {
  readonly id: string
  readonly tries: number
}

/** @internal */
export interface Rows {
  readonly answered: ReadonlyArray<string>
  readonly waiting: ReadonlyArray<Tried>
}

/** @internal */
export interface Version {
  readonly read: number
  readonly now: number
}

const listOf = <A>(items: ReadonlyArray<A>): List<A> =>
  items.reduceRight<List<A>>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

const itemsOf = <A>(list: List<A>): ReadonlyArray<A> => {
  const items: Array<A> = []
  for (let rest = list; rest.$ === 'Con'; rest = rest.tail) items.push(rest.head)
  return items
}

const heldOf = ({ answered, waiting }: Rows): Held => ({
  $: 'Held',
  answered: listOf(answered),
  waiting: listOf(waiting.map(({ id, tries }) => ({ $: 'Turn', id, tries }))),
})

const answerOf = Match.type<Outcome>().pipe(
  Match.discriminatorsExhaustive('$')({
    Saved: ({ held }): Rows => ({ answered: itemsOf(held.answered), waiting: itemsOf(held.waiting) }),
    Stale: () => 'Stale' as const,
    Clash: () => 'Clash' as const,
  }),
)

/**
 * What is kept after a save. `rows` may hold only the rows named by `id` and `causes`.
 *
 * @internal
 */
export const settle = (
  { causes, id, rows, versions }: {
    readonly rows: Rows
    readonly id: string
    readonly versions: ReadonlyArray<Version>
    readonly causes: ReadonlyArray<string>
  },
): Rows | 'Stale' | 'Clash' =>
  answerOf(core.settle(heldOf(rows), {
    $: 'Batch',
    id,
    seen: listOf(versions.map(({ now, read }) => ({ $: 'Seen', read, now }))),
    causes: listOf(causes),
  }))

/**
 * What is kept after one worker takes a waiting command. `rows` may hold only the row named by `id`.
 *
 * @internal
 */
export const take = (
  { id, next, rows, seen }: {
    readonly rows: Rows
    readonly id: string
    readonly seen: number
    readonly next: number
  },
): Rows | 'Stale' | 'Clash' => answerOf(core.take(heldOf(rows), id, seen, next))
