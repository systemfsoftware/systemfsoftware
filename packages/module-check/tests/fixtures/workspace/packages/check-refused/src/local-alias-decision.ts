import { Workflow } from '@systemfsoftware/effect-machine'
import { pgTable, text } from 'drizzle-orm/pg-core'

const options = { decide: () => 'Done' }

export const build = () => {
  const { make } = Workflow
  return make(options)
}
export const rows = pgTable('rows', { id: text('id') })
