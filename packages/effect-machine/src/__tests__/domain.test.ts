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
  initial: Empty,
  commands: [Seal],
  events: [WasSealed],
  errors: [TankSealed],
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

const plant = Domain.make({ name: 'Plant', parts: [tank] }).when(() => ({ WasSealed: Domain.publish }))

const factory = Domain.make({ name: 'Factory', parts: [plant, parcel] }).when(({ send }) => ({
  WasSealed: () => [
    send({
      command: Send.make({ grams: 5 }),
      after: Duration.hours(24),
      refused: { Weightless: () => [send({ command: Seal.make({}), refused: { TankSealed: () => [] } })] },
    }),
  ],
  WasDelivered: Domain.publish,
}))

const sent = (reactions: ReadonlyArray<Domain.Reaction>) =>
  reactions.map(({ after, command }) => ({ command, hours: Duration.toHours(after) }))

describe('Domain', (it) => {
  it('Should_SendTheCommandAfterItsDelay_When_EventOfAnInnerDomainHappens', function*({ expect }) {
    yield* expect(sent(factory.reactionsTo(WasSealed.make({})))).toEqual([
      { command: Send.make({ grams: 5 }), hours: 24 },
    ])
  })

  it('Should_SendNothing_When_EventIsOnlyPublished', function*({ expect }) {
    yield* expect([factory.reactionsTo(WasDelivered.make({})), plant.reactionsTo(WasSealed.make({}))]).toEqual([[], []])
  })

  it('Should_AnswerARefusalAtOnce_When_SentCommandIsRefused', function*({ expect }) {
    const answers = factory.reactionsTo(WasSealed.make({})).flatMap(({ refused }) => refused(Weightless.make({})))
    yield* expect(sent(answers)).toEqual([{ command: Seal.make({}), hours: 0 }])
  })

  it('Should_ShowItsCommandsAndOnlyPublishedEvents_When_Finished', function*({ expect }) {
    yield* expect([factory.commands, factory.events]).toEqual([[Seal, Send], [WasDelivered]])
  })

  it('Should_RefuseTheDeclaration_When_TwoPartsAcceptOneCommand', function*({ expect }) {
    const declare = () => Domain.make({ name: 'Twin', parts: [plant, tank] })
    yield* expect(declare).toThrow('domain "Twin": two commands share the _tag "Seal"')
  })
})
