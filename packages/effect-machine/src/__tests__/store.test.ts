import { PgliteClient } from '@effect/sql-pglite'
import {
  Domain,
  DurableObjectStore,
  Lifecycle,
  MemoryStore,
  PostgresStore,
  Process,
  Store,
} from '@systemfsoftware/effect-machine'
import { describe, layer } from '@systemfsoftware/vitest'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as SqlClient from 'effect/sql/SqlClient'
import type { SqlError } from 'effect/sql/SqlError'
import * as TestClock from 'effect/testing/TestClock'
import { objectStorage } from '../../lib/object-storage.js'
import * as Parcel from './parcel.schema.js'
import { people } from './people.js'
import * as People from './people.schema.js'
import { cafe } from './stamp-card.js'
import * as Card from './stamp-card.schema.js'
import * as Tank from './tank.schema.js'

const Empty = Lifecycle.state(Tank.Empty)
const Filling = Lifecycle.state(Tank.Filling)
const Sealed = Lifecycle.state(Tank.Sealed)
const Weighed = Process.stage(Parcel.Weighed)
const { Pour, Poured, Seal, TankSealed, WasSealed } = Tank
const { Send, WasDelivered, Weightless } = Parcel

const tank = Lifecycle.make({
  name: 'Tank',
  key: () => 'main',
  states: [Empty, Filling, Sealed],
  moves: {
    Empty: { Pour: [Filling], Seal: [Sealed] },
    Filling: { Pour: [Filling], Seal: [Sealed] },
    Sealed: {},
  },
  initial: Empty,
  commands: [Pour, Seal],
  events: [Poured, WasSealed],
  errors: { Pour: [TankSealed], Seal: [TankSealed] },
}).cells({
  Empty: {
    Pour: (_, { litres }) => Filling.enter({ litres, capacity: 1000 }, [Poured.make({ litres })]),
    Seal: () => Sealed.enter({}, [WasSealed.make({})]),
  },
  Filling: {
    Pour: ({ capacity, litres: held }, { litres }) =>
      Filling.enter({ litres: held + litres, capacity }, [Poured.make({ litres: held + litres })]),
    Seal: () => Sealed.enter({}, [WasSealed.make({})]),
  },
  Sealed: { Pour: () => TankSealed.make({}), Seal: () => TankSealed.make({}) },
})

const orders = Domain.make({
  name: 'Orders',
  asks: [Pour],
  parts: [
    tank,
    Process.make({
      name: 'Parcel',
      command: Send,
      stages: [Weighed],
      events: [WasDelivered],
      errors: [Weightless],
    })
      .steps({ Weighed: ({ grams }) => grams === 0 ? Result.fail(Weightless.make({})) : Result.succeed({ grams }) })
      .emits(() => [WasDelivered.make({})])
      .gather({}),
  ],
}).when(({ send }) => ({
  Poured: ({ litres }) => [
    send({
      command: Send.make({ grams: litres }),
      after: Duration.hours(24),
      refused: { Weightless: () => [send({ command: Seal.make({}), refused: { TankSealed: () => [] } })] },
    }),
  ],
  WasSealed: Domain.publish,
  WasDelivered: Domain.publish,
}))

const byName = (one: string, other: string) => one.localeCompare(other)

const handle = Store.handle(orders)
const deliver = Store.deliver(orders)
const pour = (litres: number) => Pour.make({ litres })

const shopWithABrokenScale = ({ weighed }: { readonly weighed: Ref.Ref<ReadonlyArray<number>> }) =>
  Domain.make({
    name: 'Shop',
    asks: [Pour, Seal],
    parts: [
      tank,
      Process.make({
        name: 'Parcel',
        command: Send,
        stages: [Weighed.needs(Schema.Struct({ checked: Schema.Boolean }))],
        events: [WasDelivered],
        errors: [],
      })
        .steps({ Weighed: ({ grams }, { checked }) => Result.succeed({ grams: checked ? grams : 0 }) })
        .emits(() => [WasDelivered.make({})])
        .gather({
          Weighed: ({ grams }) =>
            Ref.update(weighed, (all) => [...all, grams]).pipe(
              Effect.andThen(
                grams === 3 ? Effect.fail({ _tag: 'ScaleBroke' } as const) : Effect.succeed({ checked: true }),
              ),
            ),
        }),
    ],
  }).when(({ send }) => ({
    Poured: ({ litres }) => [send({ command: Send.make({ grams: litres }) })],
    WasSealed: Domain.publish,
    WasDelivered: Domain.publish,
  }))

const openShop = Effect.gen(function*() {
  const weighed = yield* Ref.make<ReadonlyArray<number>>([])
  const shop = shopWithABrokenScale({ weighed })
  yield* Store.handle(shop)({ id: 'bad', command: pour(3) })
  yield* Store.handle(shop)({ id: 'good', command: pour(4) })
  const tryOne = Effect.catchTag(Store.deliver(shop), 'ScaleBroke', () => Effect.succeed('Failed' as const))
  return { tryOne, weighed: Ref.get(weighed) }
})

const emptyTables = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`drop table if exists domain_record, domain_answer, domain_waiting`
  yield* PostgresStore.setUp
})

const stores: ReadonlyArray<{
  readonly name: string
  readonly store: Layer.Layer<Store.Store, SqlError | Store.Unavailable, SqlClient.SqlClient>
}> = [
  { name: 'memory', store: MemoryStore.layer },
  {
    name: 'a Durable Object',
    store: Layer.unwrap(Effect.sync(() => DurableObjectStore.layer(objectStorage().storage))),
  },
  { name: 'Postgres', store: PostgresStore.layer.pipe(Layer.provide(Layer.effectDiscard(emptyTables))) },
]

layer(PgliteClient.layer(), { shared: true, timeout: Duration.minutes(1) })('Store', (it) => {
  it.each(stores)('Should_DecideByTheClock_When_TheDayChanges', function*({ store }, { expect }) {
    const visit = (id: string) =>
      Store.handle(cafe)({ id, command: Card.Visit.make({ card: 'ann' }) }).pipe(
        Effect.match({ onFailure: ({ _tag }) => _tag, onSuccess: (events) => events.map(({ _tag }) => _tag) }),
      )
    const seen = yield* Effect.all([
      visit('a'),
      visit('b'),
      Effect.andThen(TestClock.adjust(Duration.days(1)), visit('c')),
    ]).pipe(Effect.provide(store))
    yield* expect(seen).toEqual([['WasStamped'], 'AlreadyToday', ['WasStamped']])
  })

  it.each(stores)('Should_ContinueFromTheSavedState_When_CommandsFollowEachOther', function*({ store }, { expect }) {
    const events = yield* handle({ id: 'a', command: pour(3) }).pipe(
      Effect.andThen(handle({ id: 'b', command: pour(4) })),
      Effect.provide(store),
    )
    yield* expect(events).toEqual([Poured.make({ litres: 7 })])
  })

  it.each(stores)('Should_GiveTheFirstAnswer_When_CommandIsRepeated', function*({ store }, { expect }) {
    const answers = yield* Effect.all([
      handle({ id: 'a', command: pour(3) }),
      handle({ id: 'b', command: pour(4) }),
      handle({ id: 'a', command: pour(3) }),
    ]).pipe(Effect.provide(store))
    yield* expect(answers).toEqual([[3], [7], [3]].map(([litres = 0]) => [Poured.make({ litres })]))
  })

  it.each(stores)('Should_Refuse_When_IdIsReusedForAnotherCommand', function*({ store }, { expect }) {
    const refused = yield* handle({ id: 'a', command: pour(3) }).pipe(
      Effect.andThen(Effect.flip(handle({ id: 'a', command: pour(4) }))),
      Effect.provide(store),
    )
    yield* expect(refused).toEqual(Store.ReusedId.make({ id: 'a' }))
  })

  it.each(stores)('Should_CountEveryCommand_When_ManyRunAtOnce', function*({ store }, { expect }) {
    const last = yield* Effect.forEach(
      Array.from({ length: 20 }, (_, at) => at),
      (at) => handle({ id: `pour ${at}`, command: pour(1) }),
      { concurrency: 'unbounded' },
    ).pipe(
      Effect.andThen(handle({ id: 'last', command: pour(0) })),
      Effect.provide(store),
    )
    yield* expect(last).toEqual([Poured.make({ litres: 20 })])
  })

  it.each(stores)('Should_KeepKeysApart_When_TheyHoldUnusualSigns', function*({ store }, { expect }) {
    const names = ['\0', '\\u0000', '\\', String.fromCharCode(0xd800), '\ufffd', '\u{1f600}']
    const registerAll = Effect.forEach(
      names,
      (username) =>
        Store.handle(people)({ id: username, command: People.Register.make({ customerId: username, username }) }),
    )
    const answers = yield* Effect.all([registerAll, registerAll]).pipe(Effect.provide(store))
    const all = names.map((
      username,
    ) => [People.WasEnrolled.make({ username }), People.WasClaimed.make({ by: username })])
    yield* expect(answers).toEqual([all, all])
  })

  it.each(stores)('Should_FindARecordAndAWaitingCommand_When_TheirNamesHoldUnusualSigns', function*(
    { store },
    { expect },
  ) {
    const names = ['\0', '\\', String.fromCharCode(0xd800)]
    const seen = yield* Effect.forEach(names, (username) =>
      Effect.gen(function*() {
        yield* Store.handle(people)({ id: username, command: People.Register.make({ customerId: username, username }) })
        const taken = yield* Effect.flip(
          Store.handle(people)({
            id: `again ${username}`,
            command: People.Register.make({ customerId: 'other', username }),
          }),
        )
        yield* handle({ id: `pour ${username}`, command: pour(3) })
        yield* TestClock.adjust(Duration.hours(24))
        return [taken, yield* deliver, yield* deliver]
      })).pipe(Effect.provide(store))
    yield* expect(seen).toEqual(names.map(() => [People.NameTaken.make({}), 'Delivered', 'Idle']))
  })

  it.each(stores)('Should_SaveEveryRecordOrNone_When_ManyClaimOneName', function*({ store }, { expect }) {
    const register = (customerId: string, username: string) =>
      Store.handle(people)({
        id: `${customerId} as ${username}`,
        command: People.Register.make({ customerId, username }),
      })
    const names = ['ann', 'bob', 'cas', 'dee', 'eve']
    const answers = yield* Effect.forEach(names, (name) => Effect.result(register(name, 'sunny')), {
      concurrency: 'unbounded',
    }).pipe(
      Effect.zip(Effect.forEach(names, (name) => Effect.result(register(name, `${name}'s own`)))),
      Effect.provide(store),
    )
    yield* expect(answers.map((some) => some.filter(Result.isFailure).map(({ failure }) => failure))).toEqual([
      Array.from({ length: 4 }, () => People.NameTaken.make({})),
      [People.AlreadyRegistered.make({})],
    ])
  })

  it.each(stores)('Should_DeliverOnceAndOnlyWhenDue_When_CommandWasSentLater', function*({ store }, { expect }) {
    const delivered = yield* Effect.gen(function*() {
      yield* handle({ id: 'a', command: pour(3) })
      const early = yield* deliver
      yield* TestClock.adjust(Duration.hours(24))
      return [early, yield* deliver, yield* deliver]
    }).pipe(Effect.provide(store))
    yield* expect(delivered).toEqual(['Idle', 'Delivered', 'Idle'])
  })

  it.each(stores)('Should_SendTheAnswerToARefusal_When_SentCommandIsRefused', function*({ store }, { expect }) {
    const refused = yield* Effect.gen(function*() {
      yield* handle({ id: 'a', command: pour(0) })
      yield* TestClock.adjust(Duration.hours(24))
      yield* deliver
      yield* deliver
      return yield* Effect.flip(handle({ id: 'b', command: pour(1) }))
    }).pipe(Effect.provide(store))
    yield* expect(refused).toEqual(TankSealed.make({}))
  })

  it.each(stores)('Should_DeliverTheOthers_When_OneDeliveryKeepsFailing', function*({ store }, { expect }) {
    const outcomes = yield* openShop.pipe(
      Effect.flatMap(({ tryOne }) => Effect.all([tryOne, tryOne, tryOne])),
      Effect.provide(store),
    )
    yield* expect([...outcomes.slice(0, 2).sort(byName), ...outcomes.slice(2)]).toEqual([
      'Delivered',
      'Failed',
      'Idle',
    ])
  })

  it.each(stores)('Should_RunEachCommandOnce_When_ManyWorkersDeliverAtOnce', function*({ store }, { expect }) {
    const weighed = yield* openShop.pipe(
      Effect.flatMap(({ tryOne, weighed }) =>
        Effect.all(Array.from({ length: 6 }, () => tryOne), { concurrency: 'unbounded' }).pipe(
          Effect.andThen(weighed),
        )
      ),
      Effect.provide(store),
    )
    yield* expect([...weighed].sort((one, other) => one - other)).toEqual([3, 7])
  })

  it.each(stores)(
    'Should_SetItAsideUntilSomebodyRetries_When_DeliveryFailedTenTimes',
    function*({ store }, { expect }) {
      const seen = yield* Effect.gen(function*() {
        const { tryOne } = yield* openShop
        const tomorrow = Effect.andThen(TestClock.adjust(Duration.days(1)), tryOne)
        const first = yield* Effect.all([tryOne, tryOne])
        const later = yield* Effect.all(Array.from({ length: 11 }, () => tomorrow))
        const waiting = (yield* Store.aside).map(({ id }) => id)
        const retried = yield* Effect.forEach(waiting, Store.retry)
        return {
          first: first.sort(byName),
          later,
          waiting: waiting.length,
          retried,
          again: yield* tryOne,
          unknown: yield* Store.retry('x'),
        }
      }).pipe(Effect.provide(store))
      yield* expect(seen).toEqual({
        first: ['Delivered', 'Failed'],
        later: [...Array.from({ length: 9 }, () => 'Failed'), 'SetAside', 'Idle'],
        waiting: 1,
        retried: ['Due'],
        again: 'Failed',
        unknown: 'NotAside',
      })
    },
  )
})

describe('DurableObjectStore', (it) => {
  it('Should_SetTheAlarmToTheNextDueTime_When_CommandsAreSavedAndTaken', function*({ expect }) {
    const { alarms, storage } = objectStorage()
    yield* Effect.gen(function*() {
      yield* handle({ id: 'a', command: pour(3) })
      yield* TestClock.adjust(Duration.hours(1))
      yield* handle({ id: 'b', command: pour(4) })
      yield* deliver
      yield* TestClock.adjust(Duration.hours(23))
      yield* deliver
    }).pipe(Effect.provide(DurableObjectStore.layer(storage)))
    yield* expect(alarms.map((time) => Duration.toHours(time))).toEqual([24, 24, 24, 24 + 1 / 60, 25])
  })
})
