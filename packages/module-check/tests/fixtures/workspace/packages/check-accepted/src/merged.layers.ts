import { Effect, Layer } from 'effect'
import { Payments } from './payments.service.js'

const base = Layer.succeed(Payments, { charge: (orderId: string) => Effect.succeed(orderId) })
const decorated = Layer.provide(base, Layer.empty)

export const layer = Layer.mergeAll(base, decorated)
