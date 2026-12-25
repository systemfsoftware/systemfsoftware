import { Payments } from '@fixture/catalog'
import { Layer } from 'effect'

export const layer = Layer.succeed(Payments, { charge: () => undefined }).pipe(Layer.provide(Layer.empty))
export const layerConfig = Layer.succeed(Payments, { charge: () => undefined }).pipe(Layer.orDie)
