import { PgliteClient } from '@effect/sql-pglite'
import { Check, DurableObjectStore, MemoryStore, PostgresStore, Store } from '@systemfsoftware/effect-machine'
import { describe, layer } from '@systemfsoftware/vitest'
import * as Arbitrary from 'effect/Arbitrary'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Predicate from 'effect/Predicate'
import type * as Schema from 'effect/Schema'
import * as SqlClient from 'effect/sql/SqlClient'
import { objectStorage } from '../../lib/object-storage.js'
import { cafe } from './stamp-card.js'
import * as Card from './stamp-card.schema.js'
import { LIMIT, right, tillWith } from './till.js'
import * as Till from './till.schema.js'

const wasPaidOut = <Event extends { readonly _tag: string }>(
  event: Event,
): event is Extract<Event, { readonly _tag: 'WasPaidOut' }> => Predicate.isTagged(event, 'WasPaidOut')

const draw = <S extends Schema.Constraint>(schema: S) => Arbitrary.sampleEffect(Arbitrary.schema(schema), { count: 50 })

/** Checks the till shop, with one thing done another way. */
const checkShop = (
  { runs = 100, store, ways = {} }: {
    readonly runs?: number
    readonly store?: Layer.Layer<Store.Store>
    readonly ways?: Partial<typeof right>
  },
) => {
  const { shop, slip } = tillWith({ ...right, ...ways })
  return Check.run({
    domain: shop,
    draw,
    asks: [Till.OpenTill, Till.PayIn, Till.PayOut],
    always: {
      LargeSumsNeedAManager: ({ events }) => events.filter(wasPaidOut).every(({ cents }) => cents <= LIMIT),
    },
    atRest: {
      EveryPaymentHasASlip: ({ records, steps }) =>
        steps.flatMap(({ events }) => events).filter(wasPaidOut).every((event) =>
          Predicate.isTagged(records.get(slip, event.slip), 'Printed')
        ),
    },
    runs,
    ...store === undefined ? {} : { store },
  })
}

const emptyTables = Effect.gen(function*() {
  const sql = yield* SqlClient.SqlClient
  yield* sql`drop table if exists domain_record, domain_answer, domain_waiting`
  yield* PostgresStore.setUp
})

type Port = Store.Store['Service']

const forgetful = (real: Port): Port => ({ ...real, save: (batch) => real.save({ ...batch, causes: [] }) })
const unreachable = (real: Port): Port => ({
  ...real,
  save: () => Effect.suspend(() => Store.Unavailable.make({ cause: 'no connection' })),
})
const changed = (change: (real: Port) => Port) =>
  Layer.effect(Store.Store, Effect.map(Store.Store, change)).pipe(Layer.provide(MemoryStore.layer))

describe('Check', (it) => {
  it('Should_SayWhatItPlayed_When_NoRuleBreaks', function*({ expect }) {
    const report = yield* checkShop({})
    yield* expect(report).toMatchObject({ rules: ['LargeSumsNeedAManager', 'EveryPaymentHasASlip'], runs: 100 })
  })

  it('Should_FindTheExactNumber_When_LimitIsOffByOne', function*({ expect }) {
    const broken = yield* Effect.flip(checkShop({ ways: { needsManager: (cents) => cents > 50_001 } }))
    yield* expect(broken).toMatchObject({
      rule: 'LargeSumsNeedAManager',
      story: [
        expect.stringContaining('OpenTill'),
        expect.stringContaining('PayIn'),
        expect.stringContaining('"cents":50001'),
      ],
    })
  })

  it('Should_FindTheImpossibleState_When_TooMuchIsPaidOut', function*({ expect }) {
    const broken = yield* Effect.flip(checkShop({ ways: { covers: ({ cents, held }) => cents <= held + 1 } }))
    yield* expect(broken).toMatchObject({ _tag: 'Broken', rule: 'IllegalState' })
  })

  it('Should_BreakTheRuleAtRest_When_NothingFollowsAnEvent', function*({ expect }) {
    const broken = yield* Effect.flip(checkShop({ ways: { prints: false } }))
    yield* expect(broken).toMatchObject({ rule: 'EveryPaymentHasASlip', story: { length: 3 } })
  })

  it('Should_NameTheAnswer_When_ItIsNeverGiven', function*({ expect }) {
    const never = yield* Effect.flip(checkShop({ runs: 50, ways: { covers: () => true, left: () => 0 } }))
    yield* expect(never).toEqual(Check.NeverHappened.make({ tags: ['TooLittle'], runs: 200 }))
  })

  it('Should_ReportTheError_When_TheCodeThrows', function*({ expect }) {
    const broken = yield* Effect.flip(checkShop({
      ways: {
        left: () => {
          throw new Error('no change left')
        },
      },
    }))
    yield* expect(broken).toMatchObject({ rule: 'the code throws', issue: 'no change left' })
  })

  it('Should_ReachTheNextDays_When_RuleBreaksOnlyThen', function*({ expect }) {
    const broken = yield* Effect.flip(Check.run({
      domain: cafe,
      draw,
      asks: [Card.Visit],
      always: {
        TwoStampsAtMost: ({ command: { card }, steps }) =>
          steps.filter(({ command }) => command.card === card).flatMap(({ events }) => events).length <= 2,
      },
      runs: 2000,
    }))
    yield* expect(broken).toMatchObject({
      rule: 'TwoStampsAtMost',
      story: expect.arrayContaining(['wait 24 hours']),
    })
  })

  it('Should_KeepEveryRule_When_SavedInADurableObject', function*({ expect }) {
    const store = Layer.unwrap(Effect.sync(() => DurableObjectStore.layer(objectStorage().storage)))
    const report = yield* checkShop({ store: Layer.orDie(store) })
    yield* expect(report).toMatchObject({ runs: 100 })
  })

  it.each([
    { issue: 'loses what an event causes', rule: 'what is due is delivered', change: forgetful },
    { issue: 'never answers', rule: 'StoreUnavailable', change: unreachable },
  ])('Should_BlameTheStore_When_ItDoesNotKeepItsWord', function*({ change, rule }, { expect }) {
    const broken = yield* Effect.flip(checkShop({ store: changed(change) }))
    yield* expect(broken).toMatchObject({ rule })
  })
})

layer(PgliteClient.layer(), { shared: true, timeout: Duration.minutes(1) })('Check on Postgres', (it) => {
  it('Should_KeepEveryRule_When_SavedInPostgres', function*({ expect }) {
    const client = yield* Effect.context<SqlClient.SqlClient>()
    const store = PostgresStore.layer.pipe(
      Layer.provide(Layer.effectDiscard(emptyTables)),
      Layer.provide(Layer.succeedContext(client)),
      Layer.orDie,
    )
    const report = yield* checkShop({ store })
    yield* expect(report).toMatchObject({ runs: 100 })
  })
})
