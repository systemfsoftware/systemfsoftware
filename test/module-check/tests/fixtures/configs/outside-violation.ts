import { Context, Effect, Layer } from 'effect'

export class Source extends Context.Service<Source, {
  readonly value: () => Effect.Effect<number>
}>()('shop/Source') {}

export const live = Layer.succeed(Source, { value: () => Effect.succeed(1) })
