import { Payments } from '@fixture/catalog'
import { Context, Effect, Layer } from 'effect'

export const layer = Payments.layer({
  charge: (orderId: string) => Effect.succeed(orderId),
})

export const layerConfig = Layer.succeed(Payments, {
  charge: (orderId: string) => Effect.succeed(orderId),
})
