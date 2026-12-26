import { pgTable, text } from 'drizzle-orm/pg-core'
import { Result, Schema } from 'effect'
import { Flow } from './catalog-barrel.js'

const Command = Schema.Struct({ id: Schema.String })
const Accepted = Schema.TaggedStruct('Accepted', {})
const Refused = Schema.TaggedStruct('Refused', {})

export const checkStock = Flow.make({
  command: Command,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: () => Result.succeed(Accepted.make({})),
})

export const stockRows = pgTable('stock_rows', { id: text('id').primaryKey() })
