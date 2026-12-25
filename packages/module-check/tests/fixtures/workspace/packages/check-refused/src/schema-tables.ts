import { pgSchema, text } from 'drizzle-orm/pg-core'

const shop = pgSchema('shop')

export const orders = shop.table('orders', { id: text('id') })
export const lines = shop.table('lines', { id: text('id') })
