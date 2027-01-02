import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import * as NodeServices from '@effect/platform-node/NodeServices'
import { PgliteClient } from '@effect/sql-pglite'
import { DurableObjectStore, MemoryStore, PostgresStore, type Store } from '@systemfsoftware/effect-machine'
import * as Argument from 'effect/cli/Argument'
import * as Command from 'effect/cli/Command'
import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as SqlClient from 'effect/sql/SqlClient'
import { objectStorage } from '../lib/object-storage.ts'
import { check as bank } from './effect-machine/tests/bank.check.ts'
import { check as orderTaking } from './effect-machine/tests/order.check.ts'

const emptied = Layer.effectDiscard(Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`drop table if exists domain_record, domain_answer, domain_waiting`
  yield* PostgresStore.setUp
}))

const stores = {
  memory: MemoryStore.layer,
  postgres: PostgresStore.layer.pipe(Layer.provide(emptied), Layer.provide(PgliteClient.layer()), Layer.orDie),
  'durable-object': Layer.unwrap(Effect.sync(() => DurableObjectStore.layer(objectStorage().storage))).pipe(
    Layer.orDie,
  ),
} satisfies Record<string, Layer.Layer<Store.Store>>

const play = Command.make('play', {
  domain: Argument.Literals('domain', ['bank', 'order-taking']),
  store: Argument.Literals('store', ['memory', 'postgres', 'durable-object']).pipe(Argument.optional),
}, ({ domain, store }) =>
  (domain === 'bank' ? bank : orderTaking)(
    Option.getOrUndefined(Option.map(store, (name) => stores[name])),
  ).pipe(
    Effect.matchEffect({
      onSuccess: ({ runs, saves }) => Console.log(`Passed ${runs} sequences, ${saves} saves`),
      onFailure: (broken) =>
        Console.log(Match.valueTags(broken, {
          Broken: ({ issue, rule }) => `Found ${rule}: ${issue}`,
          NeverHappened: ({ message }) => `Found ${message}`,
          SampleError: ({ generated }) => `Unfinished after ${generated} sequences`,
        })),
    }),
  ))

Command.run(play, { version: '1' }).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain)
