import { Workflow } from '@systemfsoftware/effect-machine'
import { pgTable, text } from 'drizzle-orm/pg-core'

const options = { decide: () => 'Done' }

const build = () => Workflow.make(options)

export const first = build()
export const second = build()
export const rows = pgTable('rows', { id: text('id') })
