import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as HashMap from 'effect/HashMap'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Predicate from 'effect/Predicate'
import * as Ref from 'effect/Ref'
import * as SaveRule from './internal/save-rule.js'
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

const named = ({ held, ids }: { readonly held: Held; readonly ids: ReadonlyArray<string> }): SaveRule.Rows => ({
  answered: ids.filter((id) => HashMap.has(held.answers, id)),
  waiting: held.waiting.filter(({ id }) => ids.includes(id)),
})

const saved = (
  { batch, held }: { readonly batch: Batch; readonly held: Held },
): readonly ['Saved' | 'Stale' | 'Clash', Held] => {
  const ids = [batch.id, ...batch.causes.map(({ id }) => id)]
  const kept = SaveRule.settle({
    rows: named({ held, ids: Arr.dedupe(ids) }),
    id: batch.id,
    versions: batch.writes.map((write) => ({ read: write.version, now: versionOf({ held, name: write }) })),
    causes: batch.causes.map(({ id }) => id),
  })
  if (Predicate.isString(kept)) return [kept, held]
  const tries = HashMap.fromIterable(kept.waiting.map((turn) => [turn.id, turn.tries]))
  return ['Saved', {
    answers: HashMap.set(held.answers, batch.id, { asked: batch.asked, answer: batch.answer }),
    rows: batch.writes.reduce(
      (rows, write) => HashMap.set(rows, nameOf(write), { version: write.version + 1, state: write.state }),
      held.rows,
    ),
    waiting: [
      ...held.waiting.filter(({ id }) => !ids.includes(id)),
      ...Arr.getSomes(
        batch.causes.map((cause) => Option.map(HashMap.get(tries, cause.id), (n) => ({ ...cause, tries: n }))),
      ),
    ],
  }]
}

const dueTime = Match.typeTags<Waiting['until']>()({
  At: ({ time }) => time,
  AskedFor: () => Number.POSITIVE_INFINITY,
})

const longestDue = ({ now, waiting }: { readonly now: number; readonly waiting: ReadonlyArray<Waiting> }) =>
  Arr.head(
    Arr.sortWith(
      waiting.filter(({ until }) => dueTime(until) <= now),
      ({ until }) => dueTime(until),
      Order.Number,
    ),
  )

const moved = (
  { held, move: { id, seen, turn } }: { readonly held: Held; readonly move: Move },
): readonly ['Moved' | 'Stale', Held] =>
  Predicate.isString(SaveRule.take({ rows: named({ held, ids: [id] }), id, seen, next: turn.tries }))
    ? ['Stale', held]
    : ['Moved', {
      ...held,
      waiting: held.waiting.map((waiting) => waiting.id === id ? { ...waiting, ...turn } : waiting),
    }]

export const layer: Layer.Layer<Store> = Layer.effect(
  Store,
  Effect.map(Ref.make(empty), (ref) => ({
    answer: (id: string) => Effect.map(Ref.get(ref), ({ answers }) => HashMap.get(answers, id)),
    read: (name: RecordName) => Effect.map(Ref.get(ref), ({ rows }) => HashMap.get(rows, nameOf(name))),
    save: (batch: Batch) => Ref.modify(ref, (held) => saved({ batch, held })),
    next: (now: number) => Effect.map(Ref.get(ref), ({ waiting }) => longestDue({ now, waiting })),
    move: (move: Move) => Ref.modify(ref, (held) => moved({ held, move })),
    aside: Effect.map(
      Ref.get(ref),
      ({ waiting }) => waiting.filter(({ until }) => Predicate.isTagged(until, 'AskedFor')),
    ),
  })),
)
