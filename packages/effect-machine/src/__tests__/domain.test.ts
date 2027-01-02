import { Domain, Lifecycle, Process } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as Duration from 'effect/Duration'
import * as Result from 'effect/Result'
import * as Parcel from './parcel.schema.js'
import * as Tank from './tank.schema.js'

const Empty = Lifecycle.state(Tank.Empty)
const Sealed = Lifecycle.state(Tank.Sealed)
const Weighed = Process.stage(Parcel.Weighed)
const { Seal, TankSealed, WasSealed } = Tank
const { Send, WasDelivered, Weightless } = Parcel

const tank = Lifecycle.make({
  name: 'Tank',
  states: [Empty, Sealed],
  moves: { Empty: { Seal: [Sealed] }, Sealed: {} },
  initial: Empty,
  key: () => 'only',
  commands: [Seal],
  events: [WasSealed],
  errors: { Seal: [TankSealed] },
}).cells({
  Empty: { Seal: () => Sealed.enter({}, [WasSealed.make({})]) },
  Sealed: { Seal: () => TankSealed.make({}) },
})

const parcel = Process.make({
  name: 'Parcel',
  command: Send,
  stages: [Weighed],
  events: [WasDelivered],
  errors: [Weightless],
})
  .steps({ Weighed: ({ grams }) => grams === 0 ? Result.fail(Weightless.make({})) : Result.succeed({ grams }) })
  .emits(() => [WasDelivered.make({})])
  .gather({})

const plant = Domain.make({ name: 'Plant', asks: [Seal], parts: [tank] }).when(() => ({ WasSealed: Domain.publish }))

const factory = Domain.make({ name: 'Factory', asks: [Seal], parts: [plant, parcel] }).when(({ send }) => ({
  WasSealed: () => [
    send({
      command: Send.make({ grams: 5 }),
      after: Duration.hours(24),
      refused: { Weightless: () => [send({ command: Seal.make({}), refused: { TankSealed: () => [] } })] },
    }),
  ],
  WasDelivered: Domain.publish,
}))

const sealed = { command: Seal.make({}), event: WasSealed.make({}) }
const delivered = { command: Send.make({ grams: 5 }), event: WasDelivered.make({}) }

const sent = (reactions: ReadonlyArray<Domain.Reaction>) =>
  reactions.map(({ after, command }) => ({ command, hours: Duration.toHours(after) }))

describe('Domain', (it) => {
  it('Should_SendTheCommandAfterItsDelay_When_EventOfAnInnerDomainHappens', function*({ expect }) {
    yield* expect(sent(factory.reactionsTo(sealed))).toEqual([
      { command: Send.make({ grams: 5 }), hours: 24 },
    ])
  })

  it('Should_SendNothing_When_EventIsOnlyPublished', function*({ expect }) {
    yield* expect([factory.reactionsTo(delivered), plant.reactionsTo(sealed)]).toEqual([[], []])
  })

  it('Should_AnswerARefusalAtOnce_When_SentCommandIsRefused', function*({ expect }) {
    const answers = factory.reactionsTo(sealed).flatMap(({ refused }) => refused(Weightless.make({})))
    yield* expect(sent(answers)).toEqual([{ command: Seal.make({}), hours: 0 }])
  })

  it('Should_Throw_When_RefusalHasNoAnswer', function*({ expect }) {
    const ask = () => factory.reactionsTo(sealed).map(({ refused }) => refused({ _tag: 'toString' }))
    yield* expect(ask).toThrow('"Send" has no answer to the refusal "toString"')
  })

  it('Should_RunOnlyTheOwnersAnswer_When_TwoDomainsKeepAPrivateEventOfOneName', function*({ expect }) {
    const sealer = Process.make({ name: 'Sealer', command: Send, stages: [Weighed], events: [WasSealed], errors: [] })
      .steps({ Weighed: ({ grams }) => Result.succeed({ grams }) })
      .emits(() => [WasSealed.make({})])
      .gather({})
    const left = Domain.make({ name: 'Left', asks: [Seal], parts: [tank] }).when(({ send }) => ({
      WasSealed: () => [send({ command: Seal.make({}), refused: { TankSealed: () => [] } })],
    }))
    const right = Domain.make({ name: 'Right', asks: [Send], parts: [sealer] }).when(({ send }) => ({
      WasSealed: () => [send({ command: Send.make({ grams: 1 }) })],
    }))
    const both = Domain.make({ name: 'Both', asks: [Seal, Send], parts: [left, right] }).when(() => ({}))

    yield* expect(sent(both.reactionsTo(sealed))).toEqual([{ command: Seal.make({}), hours: 0 }])
  })

  it('Should_ShowOnlyWhatMayBeAskedAndWhatIsPublished_When_Finished', function*({ expect }) {
    yield* expect([factory.commands, factory.events]).toEqual([[Seal], [WasDelivered]])
  })

  it('Should_RefuseTheDeclaration_When_TwoPartsAcceptOneCommand', function*({ expect }) {
    const declare = () => Domain.make({ name: 'Twin', asks: [Seal], parts: [plant, tank] })
    yield* expect(declare).toThrow('domain "Twin": two commands share the _tag "Seal"')
  })
})
