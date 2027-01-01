import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as HashMap from 'effect/HashMap'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Predicate from 'effect/Predicate'
import * as Ref from 'effect/Ref'
import { Store } from './Store.js'
import type { Answered, Batch, Move, RecordName, Row, Waiting } from './Store.js'

interface Held {
  readonly answers: HashMap.HashMap<string, Answered>
  readonly rows: HashMap.HashMap<RecordName, Row>
  readonly waiting: ReadonlyArray<Waiting>
}

const empty: Held = { answers: HashMap.empty(), rows: HashMap.empty(), waiting: [] }

const nameOf = ({ key, record }: RecordName): RecordName => ({ key, record })

const versionOf = ({ held, name }: { readonly held: Held; readonly name: RecordName }): number =>
  Option.match(HashMap.get(held.rows, nameOf(name)), { onNone: () => 0, onSome: ({ version }) => version })

const isStale = ({ batch, held }: { readonly batch: Batch; readonly held: Held }): boolean =>
  HashMap.has(held.answers, batch.id) ||
  batch.writes.some((write) => versionOf({ held, name: write }) !== write.version)

const merge = ({ batch, held }: { readonly batch: Batch; readonly held: Held }): Held => ({
  answers: HashMap.set(held.answers, batch.id, { asked: batch.asked, answer: batch.answer }),
  rows: batch.writes.reduce(
    (rows, write) => HashMap.set(rows, nameOf(write), { version: write.version + 1, state: write.state }),
    held.rows,
  ),
  waiting: [...held.waiting.filter(({ id }) => id !== batch.id), ...batch.waiting],
})

const dueTime = Match.typeTags<Waiting['until']>()({
  At: ({ time }) => time,
  AskedFor: () => Number.POSITIVE_INFINITY,
})

const longestDue = ({ now, waiting }: { readonly now: number; readonly waiting: ReadonlyArray<Waiting> }) =>
  Arr.head(
    Arr.sortWith(waiting.filter(({ until }) => dueTime(until) <= now), ({ until }) => dueTime(until), Order.Number),
  )

const moved = ({ held, move }: { readonly held: Held; readonly move: Move }): readonly ['Moved' | 'Stale', Held] =>
  held.waiting.some(({ id, tries }) => id === move.id && tries === move.seen)
    ? ['Moved', {
      ...held,
      waiting: held.waiting.map((waiting) => waiting.id === move.id ? { ...waiting, ...move.turn } : waiting),
    }]
    : ['Stale', held]

export const layer: Layer.Layer<Store> = Layer.effect(
  Store,
  Effect.map(Ref.make(empty), (ref) => ({
    answer: (id: string) => Effect.map(Ref.get(ref), ({ answers }) => HashMap.get(answers, id)),
    read: (name: RecordName) => Effect.map(Ref.get(ref), ({ rows }) => HashMap.get(rows, nameOf(name))),
    save: (batch: Batch) =>
      Ref.modify(
        ref,
        (held): readonly ['Saved' | 'Stale', Held] =>
          isStale({ batch, held }) ? ['Stale', held] : ['Saved', merge({ batch, held })],
      ),
    next: (now: number) => Effect.map(Ref.get(ref), ({ waiting }) => longestDue({ now, waiting })),
    move: (move: Move) => Ref.modify(ref, (held) => moved({ held, move })),
    aside: Effect.map(
      Ref.get(ref),
      ({ waiting }) => waiting.filter(({ until }) => Predicate.isTagged(until, 'AskedFor')),
    ),
  })),
)
