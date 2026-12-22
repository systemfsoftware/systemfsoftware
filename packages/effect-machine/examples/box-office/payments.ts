import { Context, Effect, Layer, Schema } from 'effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'
import { PRICE } from './shop.ts'

export const Charged = Schema.TaggedStruct('Charged', { receipt: Schema.Finite })
export const Declined = Schema.TaggedStruct('Declined', {})
export const Refunded = Schema.TaggedStruct('Refunded', {})

/** The provider did not answer in time, so nobody knows whether it did the work. */
export class NoAnswer extends Schema.TaggedError<NoAnswer, { readonly brand: unique symbol }>()('NoAnswer', {}) {}

const PATIENCE = '1 second'

const make = (url: string) =>
  Effect.map(HttpClient.HttpClient, (client) => {
    const ask = <A>(answer: Schema.ConstraintDecoder<A>, path: string, key: string, body: Schema.Json) =>
      client.execute(
        HttpClientRequest.post(`${url}${path}`).pipe(
          HttpClientRequest.setHeader('idempotency-key', key),
          HttpClientRequest.bodyJsonUnsafe(body),
        ),
      ).pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(answer)),
        Effect.timeout(PATIENCE),
        Effect.mapError(() => NoAnswer.make({})),
      )
    return {
      charge: (order: string, key: string) =>
        ask(Schema.Union([Charged, Declined]), '/charges', key, { order, amount: PRICE }),
      refund: (order: string, receipt: number, key: string) => ask(Refunded, '/refunds', key, { order, receipt }),
    }
  })

/** The payment provider, as the shop calls it. It does the same work once for each key. */
export class Payments extends Context.Service<Payments, Effect.Success<ReturnType<typeof make>>>()(
  '@systemfsoftware/effect-machine/examples/box-office/payments',
) {
  static readonly layer = (url: string) => Layer.effect(Payments, make(url))
}
