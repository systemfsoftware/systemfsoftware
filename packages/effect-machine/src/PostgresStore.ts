import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Order from 'effect/Order'
import * as Schema from 'effect/Schema'
import * as SqlClient from 'effect/sql/SqlClient'
import type { SqlError } from 'effect/sql/SqlError'
import * as Tables from './internal/tables.js'
import { AnsweredRows, Found, RecordRows, Save, WaitingRows } from './internal/tables.schema.js'
import { Store } from './Store.js'
import type { Batch, Move, RecordName } from './Store.js'
import { Unavailable } from './Store.schema.js'

/** The statements that make the store's three tables, for a project that keeps its own migrations. */
export const tables: ReadonlyArray<string> = Tables.tables

const runnerOf = (client: SqlClient.SqlClient) => {
  const sql = client.withoutTransforms()
  return ({ text, values }: Tables.Line) => sql.unsafe(Tables.sqlOf({ text, mark: (at) => `$${at}` }), values)
}

const locking = (names: Arr.NonEmptyReadonlyArray<string>): Tables.Line => ({
  text: [
    'select pg_advisory_xact_lock(hashtextextended(',
    ...Arr.drop(names, 1).map(() => ', 0)), pg_advisory_xact_lock(hashtextextended('),
    ', 0))',
  ],
  values: names,
})

/** Makes the tables when they are missing. Run it before the first command, in a migration or at start. */
export const setUp: Effect.Effect<void, SqlError, SqlClient.SqlClient> = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  const run = runnerOf(sql)
  yield* run(locking(['tables'])).pipe(
    Effect.andThen(Effect.forEach(Tables.tables, (table) => sql.unsafe(table))),
    sql.withTransaction,
  )
})

const unavailable = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.mapError(effect, (cause) => Unavailable.make({ cause }))

/** Saves in Postgres. Two saves that name the same record or id wait for each other; all others run at once. */
export const layer: Layer.Layer<Store, never, SqlClient.SqlClient> = Layer.effect(
  Store,
  Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    const run = runnerOf(sql)
    const decideFound = Schema.decodeUnknownEffect(Found)
    const answers = Schema.decodeUnknownEffect(AnsweredRows)
    const records = Schema.decodeUnknownEffect(RecordRows)
    const waiting = Schema.decodeUnknownEffect(WaitingRows)
    const encode = Schema.encodeEffect(Save)
    const list = (line: Tables.Line) =>
      run(line).pipe(Effect.flatMap(waiting), Effect.map(Arr.map(Tables.waitingOf)), unavailable)

    const commit = <Answer>({ decide, names, reads }: Tables.Change<Answer>) =>
      run(locking(Arr.sort(names, Order.String))).pipe(
        Effect.andThen(Effect.forEach(reads, run)),
        Effect.flatMap((found) => decideFound(found.flat())),
        Effect.map(decide),
        Effect.tap(({ writes }) => Effect.forEach(writes, run, { discard: true })),
        Effect.map(({ answer }) => answer),
        sql.withTransaction,
        Effect.provideService(SqlClient.BeginTransaction, 'BEGIN ISOLATION LEVEL READ COMMITTED'),
      )

    return {
      answer: (id: string) =>
        run(Tables.answerWith(id)).pipe(Effect.flatMap(answers), Effect.map(Arr.head), unavailable),
      read: (name: RecordName) =>
        run(Tables.recordAt(name)).pipe(Effect.flatMap(records), Effect.map(Arr.head), unavailable),
      save: (batch: Batch) => encode(batch).pipe(Effect.map(Tables.saving), Effect.flatMap(commit), unavailable),
      next: (now: number) => Effect.map(list(Tables.anyDueBy(now)), Arr.head),
      move: (move: Move) => unavailable(commit(Tables.moving(move))),
      aside: list(Tables.putAside),
    }
  }),
)
