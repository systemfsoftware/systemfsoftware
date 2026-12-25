import { Context, Effect, Layer } from 'effect'

export class Audit extends Context.Service<Audit, {
  readonly write: (line: string) => Effect.Effect<void>
}>()('shop/Audit') {}

export const layer = Layer.succeed(Audit, { write: () => Effect.void })
