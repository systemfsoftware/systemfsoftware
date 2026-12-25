import { Machine } from '@systemfsoftware/effect-machine'
import type { Effect } from 'effect'

export class Payments extends Machine.Service<Payments, {
  readonly charge: (orderId: string) => Effect.Effect<string, never>
}>()('shop/Payments') {}
