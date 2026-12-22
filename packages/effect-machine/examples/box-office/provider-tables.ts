import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** How the provider treats a request. It takes the money at once in every case but `declined` and `unreachable`. */
const how = text({ enum: ['normal', 'late', 'silent', 'declined', 'unreachable'] }).notNull()

const kind = text({ enum: ['charge', 'refund'] }).notNull()

/** What the provider will do with an order's next requests of each kind, in turn. */
export const behaviours = sqliteTable('behaviours', {
  n: integer().primaryKey(),
  order: text('order_id').notNull(),
  kind,
  how,
  /** How late a late answer is, in milliseconds. */
  wait: integer().notNull(),
})

export const charges = sqliteTable('charges', {
  n: integer().primaryKey(),
  key: text().notNull().unique(),
  order: text('order_id').notNull(),
  amount: integer().notNull(),
  taken: integer({ mode: 'boolean' }).notNull(),
})

/** One row for each key, so that a second refund of the same charge shows. */
export const refunds = sqliteTable('refunds', {
  key: text().primaryKey(),
  order: text('order_id').notNull(),
  amount: integer().notNull(),
})

export const requests = sqliteTable('requests', {
  n: integer().primaryKey(),
  order: text('order_id').notNull(),
  key: text().notNull(),
  kind,
  how,
  /** Whether the provider has answered, or the caller has stopped waiting. */
  ended: integer({ mode: 'boolean' }).notNull().default(false),
})
