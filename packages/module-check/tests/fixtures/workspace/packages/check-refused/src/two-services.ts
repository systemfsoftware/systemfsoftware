import { Context, Effect } from 'effect'

export class Stock extends Context.Service<Stock, {
  readonly count: () => Effect.Effect<number>
}>()('shop/Stock') {}

export class Prices extends Context.Service<Prices, {
  readonly quote: () => Effect.Effect<number>
}>()('shop/Prices') {}
