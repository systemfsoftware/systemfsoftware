import { Schema } from 'effect'

const SIDES = ['buy', 'sell'] as const

export class OrderTotal extends Schema.Class<OrderTotal>('OrderTotal')({
  pence: Schema.Number,
  side: Schema.Literals(SIDES),
}) {}
