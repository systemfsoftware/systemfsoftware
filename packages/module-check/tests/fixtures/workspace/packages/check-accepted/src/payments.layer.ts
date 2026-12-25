import { Effect, Layer } from 'effect'
import { Payments } from './payments.service.js'

export const layer = (prefix: string) =>
  Layer.effect(
    Payments,
    Effect.succeed({
      charge: (orderId: string) => Effect.succeed(`${prefix}:${orderId}`),
    }),
  )
