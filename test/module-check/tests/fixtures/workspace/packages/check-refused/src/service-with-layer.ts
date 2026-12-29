import { Context, Effect, Layer } from 'effect'

export class Inventory extends Context.Service<Inventory, {
  readonly count: (itemId: string) => Effect.Effect<number>
}>()('shop/Inventory') {}

export const layer = Layer.effect(
  Inventory,
  Effect.succeed({ count: () => Effect.succeed(0) }),
)
