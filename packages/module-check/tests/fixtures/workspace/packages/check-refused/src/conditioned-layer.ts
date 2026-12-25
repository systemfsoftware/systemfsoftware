import { Payments } from '@fixture/conditioned'
import { Context, Effect } from 'effect'

export const paymentsLayer = Payments.layer({
  charge: (orderId: string) => Effect.succeed(orderId),
})

export class Audit extends Context.Service<Audit, {
  readonly write: (line: string) => Effect.Effect<void>
}>()('shop/Audit') {}
