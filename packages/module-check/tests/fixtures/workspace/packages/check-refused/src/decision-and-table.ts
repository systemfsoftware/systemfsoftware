import { Workflow } from '@systemfsoftware/effect-machine'
import { pgTable, text } from 'drizzle-orm/pg-core'
import { Result, Schema } from 'effect'

const Command = Schema.Struct({ id: Schema.String })
const Accepted = Schema.TaggedStruct('Accepted', {})
const Refused = Schema.TaggedStruct('Refused', {})

export const checkStock = Workflow.make<typeof Command.Type, typeof Accepted.Type | typeof Refused.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Accepted.make({})),
})

export const stockRows = pgTable('stock_rows', { id: text('id').primaryKey() })
