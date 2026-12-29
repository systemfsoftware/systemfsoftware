import type { Effect } from 'effect'
import { Context } from 'effect'

export class Payments extends Context.Service<Payments, {
  readonly charge: (orderId: string) => Effect.Effect<string, never>
}>()('shop/ConditionedPayments') {}
