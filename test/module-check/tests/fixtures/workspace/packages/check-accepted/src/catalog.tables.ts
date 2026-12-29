import { integer, pgTable, text } from 'drizzle-orm/pg-core'

export const catalogItems = pgTable('catalog_items', {
  id: text('id').primaryKey(),
  onHand: integer('on_hand').notNull(),
})
