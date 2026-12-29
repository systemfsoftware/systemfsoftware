import { Payments } from '@fixture/catalog'
import { Layer } from 'effect'

const app = Layer.succeed(Payments, { charge: () => undefined })

export const main = Layer.launch(app)
