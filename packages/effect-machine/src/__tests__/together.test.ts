import { Domain, Lifecycle, MemoryStore, Store, Together } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import { customer, people, registration, username } from './people.js'
import * as People from './people.schema.js'

const handle = Store.handle(people)
const register = (customerId: string, wanted: string) =>
  handle({ id: `register ${customerId}`, command: People.Register.make({ customerId, username: wanted }) })
const claimAgain = (wanted: string) => register('somebody', wanted)

describe('Together', (it) => {
  it('Should_SaveBothRecords_When_EachOneAccepts', function*({ expect }) {
    const seen = yield* Effect.gen(function*() {
      const events = yield* register('ann', 'sunny')
      const taken = yield* Effect.flip(claimAgain('sunny'))
      return { events, taken }
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(seen).toEqual({
      events: [People.WasEnrolled.make({ username: 'sunny' }), People.WasClaimed.make({ by: 'ann' })],
      taken: People.NameTaken.make({}),
    })
  })

  it('Should_SaveNeither_When_OneRecordRefuses', function*({ expect }) {
    const seen = yield* Effect.gen(function*() {
      yield* register('ann', 'sunny')
      const refused = yield* Effect.flip(register('bob', 'sunny'))
      const later = yield* handle({
        id: 'bob again',
        command: People.Register.make({ customerId: 'bob', username: 'rainy' }),
      })
      return { refused, later }
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(seen).toEqual({
      refused: People.NameTaken.make({}),
      later: [People.WasEnrolled.make({ username: 'rainy' }), People.WasClaimed.make({ by: 'bob' })],
    })
  })

  it('Should_GiveANameToOneCustomer_When_ManyAskAtOnce', function*({ expect }) {
    const answers = yield* Effect.forEach(
      ['ann', 'bob', 'cas', 'dee', 'eve'],
      (customerId) => Effect.result(register(customerId, 'sunny')),
      { concurrency: 'unbounded' },
    ).pipe(Effect.provide(MemoryStore.layer))
    const refused = answers.filter(Result.isFailure).map(({ failure }) => failure)
    yield* expect(refused).toEqual(Array.from({ length: 4 }, () => People.NameTaken.make({})))
  })

  it('Should_SendWhatItsEventsCause_When_JointDecisionIsSaved', function*({ expect }) {
    const welcoming = Domain.make({
      name: 'People',
      asks: [People.Register, People.Rename, People.Release],
      parts: [customer, username, registration],
    }).when(({ send }) => ({
      WasEnrolled: ({ username: taken }) => [
        send({
          command: People.Claim.make({ username: `${taken} 2`, customerId: 'spare' }),
          refused: { NameTaken: () => [] },
        }),
      ],
      WasRenamed: Domain.publish,
      WasClaimed: Domain.publish,
      WasReleased: Domain.publish,
    }))
    const seen = yield* Effect.gen(function*() {
      yield* Store.handle(welcoming)({
        id: 'ann',
        command: People.Register.make({ customerId: 'ann', username: 'sunny' }),
      })
      const delivered = [yield* Store.deliver(welcoming), yield* Store.deliver(welcoming)]
      const spare = yield* Effect.flip(claimAgain('sunny 2'))
      return { delivered, spare }
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(seen).toEqual({ delivered: ['Delivered', 'Idle'], spare: People.NameTaken.make({}) })
  })

  it('Should_DecideInTurn_When_TwoRolesNameOneRecord', function*({ expect }) {
    const events = yield* Effect.gen(function*() {
      yield* register('ann', 'sunny')
      yield* handle({
        id: 'same name',
        command: People.ChangeName.make({ customerId: 'ann', from: 'sunny', to: 'sunny' }),
      })
      return yield* handle({
        id: 'other name',
        command: People.ChangeName.make({ customerId: 'ann', from: 'sunny', to: 'rainy' }),
      })
    }).pipe(Effect.provide(MemoryStore.layer))
    yield* expect(events).toEqual([
      People.WasRenamed.make({ to: 'rainy' }),
      People.WasReleased.make({}),
      People.WasClaimed.make({ by: 'ann' }),
    ])
  })

  it('Should_ReadARecordOnce_When_TwoRolesNameIt', function*({ expect }) {
    const reads = yield* Ref.make<ReadonlyArray<string>>([])
    yield* handle({
      id: 'same name',
      command: People.ChangeName.make({ customerId: 'ann', from: 'sunny', to: 'sunny' }),
    }).pipe(
      Effect.flip,
      Effect.provide(
        Layer.effect(
          Store.Store,
          Effect.map(Store.Store, (store) => ({
            ...store,
            read: (name: Store.RecordName) =>
              Effect.andThen(Ref.update(reads, (all) => [...all, `${name.record} ${name.key}`]), store.read(name)),
          })),
        ).pipe(Layer.provide(MemoryStore.layer)),
      ),
    )
    yield* expect(yield* Ref.get(reads)).toEqual(['People/Customer ann', 'People/Username sunny'])
  })

  it('Should_NameTheRule_When_TheRecordsDisagreeAfterwards', function*({ expect }) {
    const careless = Together.make({
      name: 'Careless',
      command: People.Register,
      of: { customer, name: username },
      always: { TheNameIsHeld: ({ after }) => Predicate.isTagged(after.name, 'Held') },
    }).sends(({ customerId, username: wanted }) => ({
      customer: People.Enroll.make({ customerId, username: wanted }),
      name: People.Release.make({ username: wanted }),
    }))
    const answer = careless.decide(
      { customer: customer.initial, name: username.initial },
      People.Register.make({ customerId: 'ann', username: 'sunny' }),
      { now: DateTime.makeUnsafe('2027-01-02T12:00:00Z') },
    )
    yield* expect(Result.getFailure(answer)).toEqual(
      Option.some(
        Lifecycle.IllegalState.make({ lifecycle: 'Careless', issue: 'the rule "TheNameIsHeld" does not hold' }),
      ),
    )
  })

  it('Should_RefuseTheDomain_When_DecidedLifecycleIsMissing', function*({ expect }) {
    const other = { ...username }
    yield* expect(() =>
      Domain.make({ name: 'People', asks: [People.Register], parts: [customer, other, registration] })
    ).toThrow(
      'domain "People": "Username" is decided over and is not a part',
    )
  })
})
