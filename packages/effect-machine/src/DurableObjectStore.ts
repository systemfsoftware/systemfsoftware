import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as Tables from './internal/tables.js'
import { AnsweredRows, DueRows, Found, RecordRows, Save, WaitingRows } from './internal/tables.schema.js'
import { Store } from './Store.js'
import type { Batch, Move, RecordName } from './Store.js'
import { Unavailable } from './Store.schema.js'

/** The part of a Durable Object's `ctx.storage` that the store uses. The object must be one with SQLite storage. */
export interface Storage {
  readonly sql: {
    readonly exec: (
      query: string,
      ...values: ReadonlyArray<string | number | null>
    ) => { readonly toArray: () => ReadonlyArray<object> }
  }
  readonly transactionSync: <A>(run: () => A) => A
  readonly setAlarm: (time: number) => PromiseLike<void>
}

const storeIn = (storage: Storage) => {
  const run = ({ text, values }: Tables.Line) =>
    storage.sql.exec(Tables.sqlOf({ text, mark: () => '?' }), ...values).toArray()

  const answers = Schema.decodeUnknownResult(AnsweredRows)
  const records = Schema.decodeUnknownResult(RecordRows)
  const waiting = Schema.decodeUnknownResult(WaitingRows)
  const due = Schema.decodeUnknownResult(DueRows)
  const encode = Schema.encodeEffect(Save)
  const decideFound = Schema.decodeUnknownResult(Found)

  const attempt = <A, E>(work: () => Result.Result<A, E>): Effect.Effect<A, Unavailable> =>
    Effect.try({ try: work, catch: (cause) => Unavailable.make({ cause }) }).pipe(
      Effect.flatMap((done) => Effect.mapError(Effect.fromResult(done), (cause) => Unavailable.make({ cause }))),
    )
  const list = (line: Tables.Line) => attempt(() => Result.map(waiting(run(line)), Arr.map(Tables.waitingOf)))

  // Called in the same step as the write before it, so the runtime keeps the write and the alarm together.
  const wake = () =>
    Result.map(due(run(Tables.firstDue)), (rows) =>
      Arr.head(rows).pipe(
        Option.flatMap((first) => Option.fromNullOr(first.due)),
        Option.map((time) => storage.setAlarm(time)),
      ))
  const awake = Option.match({
    onNone: () => Effect.void,
    onSome: (set: PromiseLike<void>) =>
      Effect.tryPromise({ try: () => set, catch: (cause) => Unavailable.make({ cause }) }),
  })

  const commit = <Answer>({ decide, reads }: Tables.Change<Answer>) =>
    attempt(() => {
      const done = storage.transactionSync(() =>
        Result.map(decideFound(reads.flatMap(run)), (found) => {
          const { answer, writes } = decide(found)
          writes.forEach(run)
          return answer
        })
      )
      return Result.flatMap(done, (answer) => Result.map(wake(), (set) => ({ answer, set })))
    }).pipe(Effect.flatMap(({ answer, set }) => Effect.as(awake(set), answer)))

  return {
    answer: (id: string) => attempt(() => Result.map(answers(run(Tables.answerWith(id))), Arr.head)),
    read: (name: RecordName) => attempt(() => Result.map(records(run(Tables.recordAt(name))), Arr.head)),
    save: (batch: Batch) =>
      encode(batch).pipe(
        Effect.mapError((cause) => Unavailable.make({ cause })),
        Effect.flatMap((save) => commit(Tables.saving(save))),
      ),
    next: (now: number) =>
      Effect.map(list(Tables.dueBy(now)), Arr.head).pipe(
        Effect.tap(Option.match({
          onNone: () => Effect.flatMap(attempt(wake), awake),
          onSome: () => Effect.void,
        })),
      ),
    move: (move: Move) => commit(Tables.moving(move)),
    aside: list(Tables.putAside),
  }
}

/**
 * Saves in the SQLite storage of one Durable Object: `DurableObjectStore.layer(ctx.storage)`. It makes its tables, and
 * sets the object's alarm to the time the next command is due, so the object's `alarm` only calls `Store.deliver`.
 */
export const layer = (storage: Storage): Layer.Layer<Store, Unavailable> =>
  Layer.effect(
    Store,
    Effect.try({
      try: () => {
        Tables.tables.forEach((table) => storage.sql.exec(table))
        return storeIn(storage)
      },
      catch: (cause) => Unavailable.make({ cause }),
    }),
  )
