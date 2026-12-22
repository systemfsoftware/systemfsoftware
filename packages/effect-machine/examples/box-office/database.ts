import { SqliteClient } from '@effect/sql-sqlite-node'
import * as SQLiteDrizzle from 'drizzle-orm/effect-sqlite-node'
import { Effect, Layer } from 'effect'

/** Opens a SQLite file that several processes share. A transaction takes the write lock when it begins. */
export const open = (config: SqliteClient.SqliteClientConfig) =>
  Layer.build(SqliteClient.layer({ busyTimeout: '10 seconds', ...config })).pipe(
    Effect.flatMap((client) => Effect.provideContext(SQLiteDrizzle.makeWithDefaults(), client)),
    Effect.orDie,
  )

/** Where a file or folder of this example is. */
export const pathOf = (name: string) => new URL(name, import.meta.url).pathname
