import { Context, Effect, Layer } from 'effect'

export class Ledger extends Context.Service<Ledger, {
  readonly entries: () => Effect.Effect<ReadonlyArray<string>>
}>()('shop/Ledger') {
  static layer = Layer.effect(
    Ledger,
    Effect.succeed({ entries: () => Effect.succeed([]) }),
  )
}
