import { Context, Layer } from 'effect'

export class Ledger extends Context.Service<Ledger, string>()(
  '@systemfsoftware/effect-gherkin-spec/tests/__fixtures__/failure-corpus/ledger',
) {}

export const ledgerLayer: Layer.Layer<Ledger, never, never> = Layer.succeed(Ledger, 'the ledger the spec read')
