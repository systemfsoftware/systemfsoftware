import { NodeHttpServer, NodeHttpServerRequest, NodeRuntime } from '@effect/platform-node'
import { Config, Console, Effect, Layer, Match, Schema } from 'effect'
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from 'effect/http'
import { createServer } from 'node:http'
import { open } from './database.ts'

/** How the provider treats one request. It takes the money at once in every case but `declined` and `unreachable`. */
const Behaviour = Schema.Struct({
  how: Schema.Literals(['normal', 'late', 'silent', 'declined', 'unreachable']),
  wait: Schema.Finite,
})

const TABLES = `
  create table if not exists behaviours (n integer primary key, order_id text not null, how text not null, wait integer not null) strict;
  create table if not exists charges (n integer primary key, key text not null unique, order_id text not null, amount integer not null, taken integer not null) strict;
  create table if not exists refunds (charge integer primary key, order_id text not null, amount integer not null) strict;
  create table if not exists requests (n integer primary key, order_id text not null, key text not null, kind text not null, how text not null, ended integer not null default 0) strict;
`

const Id = Schema.Struct({ n: Schema.Finite })
const Charge = Schema.Struct({ n: Schema.Finite, taken: Schema.Literals([0, 1]) })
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
      const db = yield* open({ path: `${folder}/provider.sqlite`, tables: TABLES })

      /** Meets a request with the next behaviour planned for its order, and notes when the caller stops waiting. */
      const meet = <E, R>(
        { key, kind, order }: { readonly order: string; readonly key: string; readonly kind: 'charge' | 'refund' },
        work: (declines: boolean) => Effect.Effect<Schema.Json, E, R>,
      ) =>
        Effect.gen(function*() {
          const [planned] = yield* db.rows(
            Behaviour,
            'delete from behaviours where n = (select min(n) from behaviours where order_id = ?) returning how, wait',
            order,
          )
          const { how, wait } = planned ?? { how: 'normal', wait: 0 }
          const [request] = yield* db.rows(
            Id,
            'insert into requests (order_id, key, kind, how) values (?, ?, ?, ?) returning n',
            order,
            key,
            kind,
            how,
          )
          const answer = Effect.map(work(how === 'declined'), (body) => HttpServerResponse.jsonUnsafe(body))
          return yield* Match.value(how).pipe(
            Match.whenOr('normal', 'declined', () => answer),
            Match.when('late', () => Effect.tap(answer, () => Effect.sleep(wait))),
            Match.when('silent', () => Effect.andThen(answer, Effect.never)),
            Match.when('unreachable', () => hangUp),
            Match.exhaustive,
            Effect.onExit(() => db.change('update requests set ended = 1 where n = ?', request?.n ?? 0)),
          )
        })

      yield* router.add(
        'POST',
        '/plans',
        Effect.gen(function*() {
          const { behaviours, order } = yield* HttpServerRequest.schemaBodyJson(
            Schema.Struct({ order: Schema.String, behaviours: Schema.Array(Behaviour) }),
          )
          yield* Effect.forEach(behaviours, ({ how, wait }) =>
            db.change('insert into behaviours (order_id, how, wait) values (?, ?, ?)', order, how, wait))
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
              yield* db.change(
                'insert or ignore into charges (key, order_id, amount, taken) values (?, ?, ?, ?)',
                key,
                order,
                amount,
                declines ? 0 : 1,
              )
              const [charge] = yield* db.rows(Charge, 'select n, taken from charges where key = ?', key)
              return charge?.taken === 1 ? { _tag: 'Charged', receipt: charge.n } : { _tag: 'Declined' }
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
            Effect.as(
              db.change(
                'insert or ignore into refunds select n, order_id, amount from charges where n = ? and taken = 1',
                receipt,
              ),
              { _tag: 'Refunded' },
            ))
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
