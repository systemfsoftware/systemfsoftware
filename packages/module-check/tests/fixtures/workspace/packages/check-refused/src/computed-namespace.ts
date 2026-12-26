import * as EffectMachine from '@systemfsoftware/effect-machine'
import * as Drizzle from 'drizzle-orm/pg-core'
import { Result, Schema } from 'effect'

const member = 'Workflow'
const Command = Schema.Struct({ id: Schema.String })
const Accepted = Schema.TaggedStruct('Accepted', {})
const Refused = Schema.TaggedStruct('Refused', {})

export const checkStock = EffectMachine[member].make<typeof Command.Type, typeof Accepted.Type | typeof Refused.Type>({
  name: 'fixture.decision',
  decide: () => Result.succeed(Accepted.make({})),
})

export const stockRows = Drizzle.pgTable('stock_rows', { id: Drizzle.text('id').primaryKey() })
