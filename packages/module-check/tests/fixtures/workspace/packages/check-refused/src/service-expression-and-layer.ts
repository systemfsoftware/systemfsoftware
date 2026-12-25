import { Payments } from '@fixture/catalog'
import { Context, Layer } from 'effect'

export const parts = {
  Clock: class extends Context.Service<never, object>()('shop/Clock') {},
  payments: Layer.succeed(Payments, { charge: () => undefined }),
}
