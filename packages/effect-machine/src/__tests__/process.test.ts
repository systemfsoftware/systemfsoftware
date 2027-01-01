import { Process } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as Schemas from './parcel.schema.js'

const Weighed = Process.stage(Schemas.Weighed)
const Stamped = Process.stage(Schemas.Stamped).needs(Schemas.Rate)
const Delivered = Process.stage(Schemas.Delivered)
const { NobodyHome, Send, WasDelivered, WasStamped, Weightless } = Schemas

const sendAt = (centsPerGram: number) =>
  Process.make({
    name: 'Send',
    command: Send,
    stages: [Weighed, Stamped],
    events: [WasStamped],
    errors: [Weightless],
  })
    .steps({
      Weighed: ({ grams }) => grams === 0 ? Result.fail(Weightless.make({})) : Result.succeed({ grams }),
      Stamped: ({ grams }, rate) => Result.succeed({ grams, postage: grams * rate.centsPerGram }),
    })
    .emits(({ postage }) => [WasStamped.make({ postage })])
    .gather({ Stamped: () => Effect.succeed({ centsPerGram }) })

const deliver = Process.make({
  name: 'Deliver',
  command: Schemas.Stamped,
  stages: [Delivered],
  events: [WasDelivered],
  errors: [NobodyHome],
})
  .steps({ Delivered: ({ postage }) => postage > 50 ? Result.fail(NobodyHome.make({})) : Result.succeed({ postage }) })
  .emits(() => [WasDelivered.make({})])
  .gather({})

const isIllegalStage = Schema.is(Process.IllegalStage)

const answerOf = <A, E>(answer: Effect.Effect<A, E>) =>
  answer.pipe(Effect.match({
    onFailure: (error) => isIllegalStage(error) ? `${error.process} ${error.stage}` : error,
    onSuccess: (done) => done,
  }))

const send = (grams: number) => answerOf(sendAt(2).run(Send.make({ grams })))
const sendAndDeliver = (grams: number) => answerOf(sendAt(2).andThen(deliver).run(Send.make({ grams })))

describe('Process', (it) => {
  it('Should_ReturnTheLastStageWithItsEvents_When_EveryStepSucceeds', function*({ expect }) {
    yield* expect(yield* send(5)).toEqual({
      stage: { _tag: 'Stamped', grams: 5, postage: 10 },
      events: [WasStamped.make({ postage: 10 })],
    })
  })

  it('Should_StopWithTheDeclaredError_When_StepRefuses', function*({ expect }) {
    yield* expect(yield* send(0)).toEqual(Weightless.make({}))
  })

  it('Should_RefuseToReachTheStage_When_StepMakesIllegalData', function*({ expect }) {
    yield* expect(yield* send(1001)).toEqual('Send Weighed')
  })

  it('Should_RefuseToReachTheStage_When_GatheredFactIsIllegal', function*({ expect }) {
    yield* expect(yield* answerOf(sendAt(-1).run(Send.make({ grams: 5 })))).toEqual('Send Stamped')
  })

  it('Should_KeepEveryEventInOrder_When_TwoProcessesAreJoined', function*({ expect }) {
    yield* expect(yield* sendAndDeliver(5)).toEqual({
      stage: { _tag: 'Delivered', postage: 10 },
      events: [WasStamped.make({ postage: 10 }), WasDelivered.make({})],
    })
  })

  it('Should_StopWithTheErrorOfEitherProcess_When_TwoAreJoined', function*({ expect }) {
    yield* expect([yield* sendAndDeliver(0), yield* sendAndDeliver(100)]).toEqual([
      Weightless.make({}),
      NobodyHome.make({}),
    ])
  })

  it('Should_RefuseTheDeclaration_When_TwoStagesShareOneTag', function*({ expect }) {
    const declare = () =>
      Process.make({ name: 'Twin', command: Send, stages: [Weighed, Weighed], events: [], errors: [] })
    yield* expect(declare).toThrow('process "Twin": two stages share the _tag "Weighed"')
  })
})
