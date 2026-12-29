import { Payments } from '@fixture/catalog'
import { Layer, pipe } from 'effect'

export const layer = pipe(Layer.succeed(Payments, { charge: () => undefined }), Layer.orDie)
export const layerConfig = pipe(Layer.succeed(Payments, { charge: () => undefined }), Layer.orDie)
