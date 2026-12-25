import { pgTableCreator, text } from 'drizzle-orm/pg-core'

const table = pgTableCreator((name) => `shop_${name}`)

export const orders = table('orders', { id: text('id') })
export const lines = table('lines', { id: text('id') })
