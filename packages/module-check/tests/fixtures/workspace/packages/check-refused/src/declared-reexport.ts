import { Flow } from '@fixture/declared'
import { pgTable, text } from 'drizzle-orm/pg-core'

export const checkStock = Flow.make({ decide: () => 'Accepted' })

export const stockRows = pgTable('stock_rows', { id: text('id') })
