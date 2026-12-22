import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { it } from '@systemfsoftware/vitest'
import { Cause, Deferred, Duration, Effect, Exit, Fiber, Layer, Result, Schema, Stream } from 'effect'

const Answer = Schema.TaggedStruct('Answered', { value: Schema.String })
const Done = Schema.TaggedStruct('Done', { value: Schema.String })
const Failed = Schema.TaggedStruct('Failed', { detail: Schema.String })
const Tick = Schema.TaggedStruct('Tick', {})

const AnswerTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/tests/AnswerDecision')
type AnswerTypeId = typeof AnswerTypeId

class Accepted extends Schema.TaggedClass<Accepted, { readonly brand: unique symbol }>()('Accepted', {
  value: Schema.String,
}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

class Refused extends Schema.TaggedClass<Refused, { readonly brand: unique symbol }>()('Refused', {}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

const answerDecision = Workflow.make({
  command: Answer,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: (answer: typeof Answer.Type) =>
    Result.succeed(answer.value.length > 0 ? Accepted.make({ value: answer.value }) : Refused.make({})),
})

class Greeter extends Machine.Service<Greeter, {
  readonly greet: () => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Greeter') {}

const Asking = Schema.TaggedStruct('Asking', {})

const greeterMachine = Machine.make({
  outcomes: [Done, Failed],
  start: (_input: undefined) => Asking.make({}),
  states: {
    Asking: Machine.work(Asking, {
      run: () => Greeter.use((greeter) => greeter.greet()),
      answer: Answer,
      within: () => Duration.seconds(1),
      decide: {
        workflow: answerDecision,
        command: (_state, answer) => answer,
      },
      on: {
        Accepted: (_state, decision) => Done.make({ value: decision.value }),
        Refused: () => Failed.make({ detail: 'empty answer' }),
        Undecodable: (_state, fact) => Failed.make({ detail: fact.message }),
        TimedOut: () => Failed.make({ detail: 'timed out' }),
      },
    }),
  },
})

const Waiting = Schema.TaggedStruct('Waiting', {})
const Expired = Schema.TaggedStruct('Expired', {})

const failureText = <A>(exit: Exit.Exit<A>) =>
  Exit.match(exit, {
    onSuccess: () => 'succeeded',
    onFailure: (cause) => String(Cause.squash(cause)),
  })

const waitingMachine = Machine.make({
  outcomes: [Expired],
  start: (_input: undefined) => Waiting.make({}),
  states: {
    Waiting: Machine.wait(Waiting, {
      signals: [Tick],
      within: () => Duration.seconds(1),
      on: {
        Tick: () => Expired.make({}),
        TimedOut: () => Expired.make({}),
      },
    }),
  },
})

it('Should_BindTheServiceReceiver_When_TheLiveImplementationUsesThis', function*({ expect }) {
  const live = {
    prefix: 'hello',
    greet() {
      return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
    },
  }
  const outcome = yield* Machine.run(greeterMachine, {
    input: undefined,
    signals: Stream.empty,
    layer: Greeter.layer(live),
  })
  yield* expect(outcome).toEqual(Done.make({ value: 'hello-world' }))
})

it('Should_CopyPrototypeMethods_When_TheLiveImplementationIsAClassInstance', function*({ expect }) {
  class LiveGreeter {
    readonly prefix = 'class'

    greet() {
      return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
    }
  }
  const outcome = yield* Machine.run(greeterMachine, {
    input: undefined,
    signals: Stream.empty,
    layer: Greeter.layer(new LiveGreeter()),
  })
  yield* expect(outcome).toEqual(Done.make({ value: 'class-world' }))
})

it('Should_FailWithTheSignalStreamDefect_When_TheSignalStreamDies', function*({ expect }) {
  const signals = Stream.fromEffect(Effect.die(new Error('signal-stream-defect')))
  const exit = yield* Effect.exit(
    Machine.run(waitingMachine, {
      input: undefined,
      signals,
      layer: Layer.empty,
    }),
  )
  yield* expect(failureText(exit)).toContain('signal-stream-defect')
})

it('Should_FailWithTheSignalStreamDefect_When_TheSignalStreamDiesAfterASignal', function*({ expect }) {
  const signals = Stream.concat(
    Stream.fromEffect(Effect.sleep(Duration.millis(10)).pipe(Effect.as(Tick.make({})))),
    Stream.fromEffect(Effect.die(new Error('signal-stream-defect-after-signal'))),
  )
  const exit = yield* Effect.exit(
    Machine.run(waitingMachine, {
      input: undefined,
      signals,
      layer: Layer.empty,
    }),
  )
  yield* expect(failureText(exit)).toContain('signal-stream-defect-after-signal')
})

it('Should_StopTheSignalStream_When_TheRunIsInterrupted', function*({ expect }) {
  const events: Array<string> = []
  const started = yield* Deferred.make<void>()
  const signals = Stream.fromEffect(
    Effect.gen(function*() {
      yield* Deferred.succeed(started, undefined)
      return yield* Effect.never
    }).pipe(
      Effect.onInterrupt(() =>
        Effect.sync(() => {
          events.push('stream-interrupted')
        })
      ),
    ),
  )
  const fiber = yield* Effect.forkChild(
    Machine.run(waitingMachine, {
      input: undefined,
      signals,
      layer: Layer.empty,
    }),
  )
  yield* Deferred.await(started)
  yield* Fiber.interrupt(fiber)
  yield* expect(events).toEqual(['stream-interrupted'])
})
