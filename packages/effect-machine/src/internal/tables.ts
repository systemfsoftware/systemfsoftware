import * as Arr from 'effect/Array'
import * as Match from 'effect/Match'
import * as Predicate from 'effect/Predicate'
import type { Move, RecordName, Until, Waiting } from '../Store.js'
import { idsOf, mayTake, settle } from './keeping.js'
import { toNameText } from './name-text.schema.js'
import type { Rows } from './save-rule.js'
import type { Found, Save, WaitingRows } from './tables.schema.js'

/** @internal */
export type Value = string | number | null

/**
 * One SQL statement: the text around its values, and the values.
 *
 * @internal
 */
export interface Line {
  readonly text: ReadonlyArray<string>
  readonly values: ReadonlyArray<Value>
}

/**
 * What a store does in one transaction: it reads, decides and writes. Nothing is written unless `decide` says so.
 *
 * @internal
 */
export interface Change<Answer> {
  readonly names: Arr.NonEmptyReadonlyArray<string>
  readonly reads: ReadonlyArray<Line>
  readonly decide: (found: Found) => { readonly answer: Answer; readonly writes: ReadonlyArray<Line> }
}

const line = (text: TemplateStringsArray, ...values: ReadonlyArray<Value>): Line => ({ text, values })

const among = ({ ids, text }: { readonly text: string; readonly ids: ReadonlyArray<string> }): Line => ({
  text: [`${text} in (`, ...Arr.drop(ids, 1).map(() => ', '), ')'],
  values: ids,
})

// A Durable Object takes at most 100 values in one statement.
const MOST_VALUES = 100

const amongAll = ({ ids, text }: { readonly text: string; readonly ids: ReadonlyArray<string> }): ReadonlyArray<Line> =>
  Arr.chunksOf(ids, MOST_VALUES).map((some) => among({ text, ids: some }))

/** @internal */
export const sqlOf = (
  { mark, text }: { readonly text: ReadonlyArray<string>; readonly mark: (at: number) => string },
): string => text.reduce((sql, part, at) => at === 0 ? part : `${sql}${mark(at)}${part}`, '')

/** @internal */
export const tables: Arr.NonEmptyReadonlyArray<string> = [
  `create table if not exists domain_record (
  record text not null,
  key text not null,
  version integer not null,
  state text not null,
  primary key (record, key)
)`,
  `create table if not exists domain_answer (
  id text not null primary key,
  asked text not null,
  answer text not null
)`,
  `create table if not exists domain_waiting (
  id text not null primary key,
  tries integer not null,
  due double precision,
  command text not null,
  trail text not null
)`,
  'create index if not exists domain_waiting_due on domain_waiting (due)',
]

const dueOf = Match.typeTags<Until>()({ At: ({ time }) => time, AskedFor: () => null })

/** @internal */
export const waitingOf = ({ due, ...row }: typeof WaitingRows.Type[number]): Waiting => ({
  ...row,
  until: Predicate.isNull(due) ? { _tag: 'AskedFor' } : { _tag: 'At', time: due },
})

/** @internal */
export const answerWith = (id: string): Line =>
  line`select asked, answer from domain_answer where id = ${toNameText(id)}`

/** @internal */
export const recordAt = ({ key, record }: RecordName): Line =>
  line`select version, state from domain_record where record = ${toNameText(record)} and key = ${toNameText(key)}`

/** @internal */
export const dueBy = (now: number): Line =>
  line`select id, tries, due, command, trail from domain_waiting where due <= ${now} order by due, id limit 1`

/**
 * One of the 32 commands that are due the longest. Workers that ask at the same moment then seldom want the same one.
 *
 * @internal
 */
export const anyDueBy = (now: number): Line =>
  line`select id, tries, due, command, trail from (select * from domain_waiting where due <= ${now} order by due, id limit 32) as oldest order by random() limit 1`

/** @internal */
export const putAside: Line =
  line`select id, tries, due, command, trail from domain_waiting where due is null order by id`

/** @internal */
export const firstDue: Line = line`select min(due) as due from domain_waiting`

const waitingWith = (ids: ReadonlyArray<string>) =>
  amongAll({ text: `select 'waiting' as kind, id as name, tries as count from domain_waiting where id`, ids })

const rowsOf = (found: Found): Rows => ({
  answered: found.filter(({ kind }) => kind === 'answered').map(({ name }) => name),
  waiting: found.filter(({ kind }) => kind === 'waiting').map(({ count, name }) => ({ id: name, tries: count })),
})

/** @internal */
export const saving = (batch: Save): Change<'Saved' | 'Stale' | 'Clash'> => {
  const ids = idsOf(batch)
  return {
    names: [
      ...Arr.map(ids, (id) => `id ${id}`),
      ...batch.writes.map(({ key, record }) => `record ${record.length} ${record} ${key}`),
    ],
    reads: [
      ...amongAll({ text: `select 'answered' as kind, id as name, 0 as count from domain_answer where id`, ids }),
      ...waitingWith(ids),
      ...batch.writes.map(({ key, record }, at) =>
        line`select 'version' as kind, ${`${at}`} as name, version as count from domain_record where record = ${record} and key = ${key}`
      ),
    ],
    decide: (found) => {
      const versionAt = (at: number) =>
        found.find(({ kind, name }) => kind === 'version' && name === `${at}`)?.count ?? 0
      const settled = settle({ batch, rows: rowsOf(found), versions: batch.writes.map((_, at) => versionAt(at)) })
      if (Predicate.isString(settled)) return { answer: settled, writes: [] }
      return {
        answer: 'Saved',
        writes: [
          ...amongAll({ text: 'delete from domain_waiting where id', ids }),
          line`insert into domain_answer (id, asked, answer) values (${batch.id}, ${batch.asked}, ${batch.answer})`,
          ...batch.writes.map(({ key, record, state, version }) =>
            line`insert into domain_record (record, key, version, state) values (${record}, ${key}, ${
              version + 1
            }, ${state}) on conflict (record, key) do update set version = excluded.version, state = excluded.state`
          ),
          ...settled.map(({ command, id, trail, tries, until }) =>
            line`insert into domain_waiting (id, tries, due, command, trail) values (${id}, ${tries}, ${
              dueOf(until)
            }, ${command}, ${trail})`
          ),
        ],
      }
    },
  }
}

/** @internal */
export const moving = ({ id: name, ...rest }: Move): Change<'Moved' | 'Stale'> => {
  const move = { ...rest, id: toNameText(name) }
  return {
    names: [`id ${move.id}`],
    reads: waitingWith([move.id]),
    decide: (found) =>
      mayTake({ move, rows: rowsOf(found) })
        ? {
          answer: 'Moved',
          writes: [
            line`update domain_waiting set tries = ${move.turn.tries}, due = ${
              dueOf(move.turn.until)
            } where id = ${move.id}`,
          ],
        }
        : { answer: 'Stale', writes: [] },
  }
}
