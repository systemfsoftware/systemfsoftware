import { Effect, Schema, type Scope } from 'effect'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

export interface Database {
  /** The rows a statement returns, decoded. */
  readonly rows: <A>(
    row: Schema.ConstraintDecoder<A>,
    sql: string,
    ...values: ReadonlyArray<SQLInputValue>
  ) => Effect.Effect<ReadonlyArray<A>>
  /** How many rows a statement changed. */
  readonly change: (sql: string, ...values: ReadonlyArray<SQLInputValue>) => Effect.Effect<number>
  /** Acts at a moment when no process is in the middle of a write. */
  readonly betweenWrites: (act: () => void) => Effect.Effect<void>
}

/** One SQLite file shared by several processes. Each statement is its own transaction. */
export const open = (
  { path, tables }: { readonly path: string; readonly tables: string },
): Effect.Effect<Database, never, Scope.Scope> =>
  Effect.map(
    Effect.acquireRelease(
      Effect.sync(() => {
        const file = new DatabaseSync(path, { timeout: 10_000 })
        file.exec('pragma journal_mode = wal')
        file.exec(tables)
        return file
      }),
      (file) => Effect.sync(() => file.close()),
    ),
    (file) => ({
      rows: (row, sql, ...values) =>
        Effect.orDie(Effect.flatMap(
          Effect.sync(() => file.prepare(sql).all(...values)),
          Schema.decodeUnknownEffect(Schema.Array(row)),
        )),
      change: (sql, ...values) => Effect.sync(() => Number(file.prepare(sql).run(...values).changes)),
      betweenWrites: (act) =>
        Effect.sync(() => {
          file.exec('begin immediate')
          act()
          file.exec('commit')
        }),
    }),
  )
