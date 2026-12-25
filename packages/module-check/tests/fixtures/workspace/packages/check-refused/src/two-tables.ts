import { integer, pgTable, text } from 'drizzle-orm/pg-core'

export const orders = pgTable('orders', { id: text('id').primaryKey() })
export const orderLines = pgTable('order_lines', {
  orderId: text('order_id').primaryKey(),
  quantity: integer('quantity').notNull(),
})
