import { NodeHttpServer, NodeHttpServerRequest, NodeRuntime } from '@effect/platform-node'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { createInsertSchema } from 'drizzle-orm/effect-schema'
import { migrate } from 'drizzle-orm/effect-sqlite-node/migrator'
import { Config, Console, Effect, Layer, Match, Schema } from 'effect'
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http'
import { createServer } from 'node:http'
import { open, pathOf } from './database.ts'
import { behaviours, charges, refunds, requests } from './provider-tables.ts'

const Plan = Schema.NonEmptyArray(createInsertSchema(behaviours))
const Key = Schema.Struct({ 'idempotency-key': Schema.String })

const hangUp = Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
  Effect.sync(() => {
    NodeHttpServerRequest.toIncomingMessage(request).socket.destroy()
    return HttpServerResponse.empty()
  }))

const routes = (folder: string) =>
  Layer.effectDiscard(
    Effect.gen(function*() {
      const router = yield* HttpRouter.HttpRouter
      const db = yield* open({ filename: `${folder}/provider.sqlite` })
      yield* migrate(db, { migrationsFolder: pathOf('./provider-migrations') })

      /** Meets a request with the next behaviour planned for its order and kind, and notes when the caller stops waiting. */
      const meet = <E, R>(
        { key, kind, order }: { readonly order: string; readonly key: string; readonly kind: 'charge' | 'refund' },
        work: (declines: boolean) => Effect.Effect<Schema.Json, E, R>,
      ) =>
        Effect.gen(function*() {
          const [planned] = yield* db.delete(behaviours).where(inArray(
            behaviours.n,
            db.select({ n: behaviours.n }).from(behaviours).where(
              and(eq(behaviours.order, order), eq(behaviours.kind, kind)),
            )
              .orderBy(asc(behaviours.n)).limit(1),
          )).returning()
          const { how, wait } = planned ?? { how: 'normal', wait: 0 }
          const received = yield* db.insert(requests).values({ order, key, kind, how }).returning({ n: requests.n })
          const answer = Effect.map(work(how === 'declined'), (body) => HttpServerResponse.jsonUnsafe(body))
          return yield* Match.value(how).pipe(
            Match.whenOr('normal', 'declined', () => answer),
            Match.when('late', () => Effect.tap(answer, () => Effect.sleep(wait))),
            Match.when('silent', () => Effect.andThen(answer, Effect.never)),
            Match.when('unreachable', () => hangUp),
            Match.exhaustive,
            Effect.onExit(() =>
              Effect.orDie(
                db.update(requests).set({ ended: true }).where(inArray(requests.n, received.map(({ n }) => n))),
              )
            ),
          )
        })

      yield* router.add(
        'POST',
        '/plans',
        Effect.gen(function*() {
          const plan = yield* HttpServerRequest.schemaBodyJson(Plan)
          yield* db.insert(behaviours).values([...plan])
          return HttpServerResponse.empty()
        }),
      )

      yield* router.add(
        'POST',
        '/charges',
        Effect.gen(function*() {
          const { 'idempotency-key': key } = yield* HttpServerRequest.schemaHeaders(Key)
          const { amount, order } = yield* HttpServerRequest.schemaBodyJson(
            Schema.Struct({ order: Schema.String, amount: Schema.Finite }),
          )
          return yield* meet({ order, key, kind: 'charge' }, (declines) =>
            Effect.gen(function*() {
              yield* db.insert(charges).values({ key, order, amount, taken: !declines }).onConflictDoNothing()
              const [charge] = yield* db.select().from(charges).where(eq(charges.key, key))
              return charge?.taken === true ? { _tag: 'Charged', receipt: charge.n } : { _tag: 'Declined' }
            }))
        }),
      )

      yield* router.add(
        'POST',
        '/refunds',
        Effect.gen(function*() {
          const { 'idempotency-key': key } = yield* HttpServerRequest.schemaHeaders(Key)
          const { order, receipt } = yield* HttpServerRequest.schemaBodyJson(
            Schema.Struct({ order: Schema.String, receipt: Schema.Finite }),
          )
          return yield* meet({ order, key, kind: 'refund' }, () =>
            Effect.gen(function*() {
              const taken = yield* db.select().from(charges).where(and(eq(charges.n, receipt), eq(charges.taken, true)))
              yield* Effect.forEach(
                taken,
                ({ amount }) => db.insert(refunds).values({ key, order, amount }).onConflictDoNothing(),
              )
              return { _tag: 'Refunded' }
            }))
        }),
      )
    }),
  )

NodeRuntime.runMain(
  Effect.flatMap(Config.String('FOLDER'), (folder) =>
    Layer.launch(
      HttpServer.addressFormattedWith(Console.log).pipe(
        Layer.effectDiscard,
        Layer.provideMerge(HttpRouter.serve(routes(folder), { disableListenLog: true, disableLogger: true })),
        Layer.provide(NodeHttpServer.layer(() => createServer(), { port: 0, host: '127.0.0.1' })),
      ),
    )),
)
