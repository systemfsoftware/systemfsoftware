import { Domain, Lifecycle, MemoryStore, Process, Store } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as TestClock from 'effect/testing/TestClock'
import * as Parcel from './parcel.schema.js'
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
  initial: Empty,
  commands: [Pour, Seal],
  events: [Poured, WasSealed],
  errors: [TankSealed],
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

const handle = Store.handle(orders)
const deliver = Store.deliver(orders)
const pour = (litres: number) => Pour.make({ litres })

describe('Store', (it) => {
  it('Should_ContinueFromTheSavedState_When_CommandsFollowEachOther', function*({ expect }) {
    const events = yield* handle({ id: 'a', command: pour(3) }).pipe(
      Effect.andThen(handle({ id: 'b', command: pour(4) })),
      Effect.provide(MemoryStore.layer),
    )
    yield* expect(events).toEqual([Poured.make({ litres: 7 })])
  })

  it('Should_GiveTheFirstAnswer_When_CommandIsRepeated', function*({ expect }) {
    const answers = yield* Effect.all([
      handle({ id: 'a', command: pour(3) }),
      handle({ id: 'b', command: pour(4) }),
      handle({ id: 'a', command: pour(3) }),
    ]).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(answers).toEqual([[3], [7], [3]].map(([litres = 0]) => [Poured.make({ litres })]))
  })

  it('Should_Refuse_When_IdIsReusedForAnotherCommand', function*({ expect }) {
    const refused = yield* handle({ id: 'a', command: pour(3) }).pipe(
      Effect.andThen(Effect.flip(handle({ id: 'a', command: pour(4) }))),
      Effect.provide(MemoryStore.layer),
    )
    yield* expect(refused).toEqual(Store.ReusedId.make({ id: 'a' }))
  })

  it('Should_CountEveryCommand_When_ManyRunAtOnce', function*({ expect }) {
    const last = yield* Effect.forEach(
      Array.from({ length: 20 }, (_, at) => at),
      (at) => handle({ id: `pour ${at}`, command: pour(1) }),
      { concurrency: 'unbounded' },
    ).pipe(
      Effect.andThen(handle({ id: 'last', command: pour(0) })),
      Effect.provide(MemoryStore.layer),
    )
    yield* expect(last).toEqual([Poured.make({ litres: 20 })])
  })

  it('Should_DeliverOnceAndOnlyWhenDue_When_CommandWasSentLater', function*({ expect }) {
    const delivered = yield* Effect.gen(function*() {
      yield* handle({ id: 'a', command: pour(3) })
      const early = yield* deliver
      yield* TestClock.adjust(Duration.hours(24))
      return [early, yield* deliver, yield* deliver]
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(delivered).toEqual(['Idle', 'Delivered', 'Idle'])
  })

  it('Should_SendTheAnswerToARefusal_When_SentCommandIsRefused', function*({ expect }) {
    const refused = yield* Effect.gen(function*() {
      yield* handle({ id: 'a', command: pour(0) })
      yield* TestClock.adjust(Duration.hours(24))
      yield* deliver
      yield* deliver
      return yield* Effect.flip(handle({ id: 'b', command: pour(1) }))
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(refused).toEqual(TankSealed.make({}))
  })
})
