import { Payments } from '@fixture/catalog'
import { Effect, Layer } from 'effect'

const base = Layer.succeed(Payments, { charge: () => undefined })

export const layerWith = (quiet: boolean) => {
  if (quiet) return base.pipe(Layer.provide(Layer.empty))
  return Layer.effect(Payments, Effect.succeed({ charge: () => undefined })).pipe(Layer.provide(base))
}
