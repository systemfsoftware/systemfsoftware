import type { DurableObjectStore } from '@systemfsoftware/effect-machine'
import { DatabaseSync } from 'node:sqlite'

/** A Durable Object's storage over Node's SQLite: one database, one alarm. */
export const objectStorage = () => {
  const database = new DatabaseSync(':memory:')
  const alarms: Array<number> = []
  const storage: DurableObjectStore.Storage = {
    sql: {
      exec: (query, ...values) => {
        const rows = database.prepare(query).all(...values)
        return { toArray: () => rows }
      },
    },
    transactionSync: (run) => {
      database.exec('begin')
      try {
        const done = run()
        database.exec('commit')
        return done
      } catch (cause) {
        database.exec('rollback')
        throw cause
      }
    },
    setAlarm: (time) => {
      alarms.push(time)
      return Promise.resolve()
    },
  }
  return { alarms, storage }
}
