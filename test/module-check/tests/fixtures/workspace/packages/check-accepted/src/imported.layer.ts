import { Payments } from '@fixture/catalog'
import { Effect } from 'effect'

export const layer = Payments.layer({
  charge: (orderId: string) => Effect.succeed(orderId),
})
