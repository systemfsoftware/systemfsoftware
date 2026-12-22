import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const orders = sqliteTable('orders', {
  n: integer().primaryKey(),
  id: text().notNull().unique(),
  seat: integer().notNull(),
  holdEnds: integer('hold_ends').notNull(),
  /** The version that started the order, once a worker has. */
  version: integer(),
  claimedBy: integer('claimed_by'),
  claimedUntil: integer('claimed_until').notNull().default(0),
})

export const cancellations = sqliteTable('cancellations', { order: text('order_id').primaryKey() })

/** Cancellations that no worker has heard of yet. */
export const notices = sqliteTable('notices', { order: text('order_id').primaryKey() })

export const tickets = sqliteTable('tickets', { order: text('order_id').primaryKey() })

/** What buyers were told. A second, different answer gets a row of its own, so that the audit sees it. */
export const told = sqliteTable('told', {
  n: integer().primaryKey(),
  order: text('order_id').notNull(),
  outcome: text({ enum: ['Ticket', 'Declined', 'Expired', 'Cancelled'] }).notNull(),
})

/** The machine's saved steps. */
export const steps = sqliteTable('steps', {
  id: text().primaryKey(),
  revision: integer().notNull(),
  body: text().notNull(),
})

/** Each run of an order by a worker. `ended` stays null when the worker died during it. */
export const runs = sqliteTable('runs', {
  n: integer().primaryKey(),
  order: text('order_id').notNull(),
  pid: integer().notNull(),
  version: integer().notNull(),
  ended: text(),
})
