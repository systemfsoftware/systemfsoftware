import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import { it } from '@systemfsoftware/vitest'
import {
  Cause,
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Match,
  Result,
  Schema,
  Stream,
} from 'effect'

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

class Step extends Machine.Service<Step, {
  readonly read: (n: number) => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Step') {}

const Asking = Schema.TaggedStruct('Asking', {})

const greeterMachine = Machine.make({
  outcomes: [Done, Failed],
  start: (_input: undefined) => Asking.make({}),
  states: {
    Asking: Machine.work(Asking, {
      run: () => Greeter.calls.greet(),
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

it('Should_FailWithAServiceLayerMessage_When_TheLayerValueWasNotMadeByServiceLayer', function*({ expect }) {
  const context = yield* Effect.scoped(
    Layer.build(Greeter.layer({ greet: () => Effect.succeed(Answer.make({ value: 'valid' })) })),
  )
  const forged = Layer.succeed(Greeter, Object.assign({}, Context.get(context, Greeter)))
  const exit = yield* Effect.exit(
    Machine.run(greeterMachine, {
      input: undefined,
      signals: Stream.empty,
      layer: forged,
    }),
  )
  const text = failureText(exit)
  yield* expect(text).toContain('Machine.Service.layer')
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

it('Should_RunTheWorkAgain_When_WorkStateTransitionsToItself', function*({ expect }) {
  const Would = Schema.TaggedStruct('Would', { n: Schema.Finite })
  const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
  const Finished = Schema.TaggedStruct('Finished', { value: Schema.String })
  const runs: Array<number> = []
  const step = Machine.work(Would, {
    run: ({ n }) => Step.calls.read(n),
    answer: Answer,
    within: () => Duration.millis(100),
    decide: { workflow: answerDecision, command: (_state, answer) => answer },
    on: {
      Accepted: (_state, decision) =>
        Match.value(Number(decision.value) < 2).pipe(
          Match.when(true, () => Would.make({ n: Number(decision.value) + 1 })),
          Match.when(false, () => Finished.make({ value: decision.value })),
          Match.exhaustive,
        ),
      Refused: () => Expired.make({ at: -1 }),
      Undecodable: () => Expired.make({ at: -2 }),
      TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
    },
  })
  const machine = Machine.make({
    outcomes: [Expired, Finished],
    start: (_input: undefined) => Would.make({ n: 0 }),
    states: { Would: step },
  })
  const outcome = yield* Machine.run(machine, {
    input: undefined,
    signals: Stream.empty,
    layer: Step.layer({
      read: (n) =>
        Effect.sync(() => {
          runs.push(n)
          return Answer.make({ value: String(n) })
        }),
    }),
  })
  yield* expect({ outcome, runs }).toEqual({ outcome: Finished.make({ value: '2' }), runs: [0, 1, 2] })
})

it('Should_RestartTheDeadline_When_WaitStateTransitionsToItself', function*({ expect }) {
  const Wait = Schema.TaggedStruct('Wait', {})
  const Sig = Schema.TaggedStruct('Sig', {})
  const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
  const step = Machine.wait(Wait, {
    signals: [Sig],
    within: () => Duration.millis(100),
    on: {
      Sig: () => Wait.make({}),
      TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
    },
  })
  const machine = Machine.make({
    outcomes: [Expired],
    start: (_input: undefined) => Wait.make({}),
    states: { Wait: step },
  })
  const startedAt = yield* Clock.currentTimeMillis
  const outcome = yield* Machine.run(machine, {
    input: undefined,
    signals: Stream.fromEffect(Effect.sleep(Duration.millis(40)).pipe(Effect.as(Sig.make({})))),
    layer: Layer.empty,
  })
  yield* expect(outcome).toEqual(Expired.make({ at: startedAt + 140 }))
})

it('Should_FailNamingTheState_When_StateDeadlineIsNotFinite', function*({ expect }) {
  const Wait = Schema.TaggedStruct('Wait', {})
  const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
  const step = Machine.wait(Wait, {
    signals: [],
    within: () => Duration.infinity,
    on: {
      TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
    },
  })
  const machine = Machine.make({
    outcomes: [Expired],
    start: (_input: undefined) => Wait.make({}),
    states: { Wait: step },
  })
  const exit = yield* Effect.exit(
    Machine.run(machine, {
      input: undefined,
      signals: Stream.empty,
      layer: Layer.empty,
    }),
  )
  const text = failureText(exit)
  yield* expect({ namesWait: text.includes('Wait'), namesFinite: text.includes('not finite') }).toEqual({
    namesWait: true,
    namesFinite: true,
  })
})

it('Should_FailNamingTheState_When_WorkDeadlineIsNotFinite', function*({ expect }) {
  const Would = Schema.TaggedStruct('Would', {})
  const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
  const step = Machine.work(Would, {
    run: () => Step.calls.read(0),
    answer: Answer,
    within: () => Duration.infinity,
    decide: { workflow: answerDecision, command: (_state, answer) => answer },
    on: {
      Accepted: () => Expired.make({ at: 0 }),
      Refused: () => Expired.make({ at: 0 }),
      Undecodable: () => Expired.make({ at: 0 }),
      TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
    },
  })
  const machine = Machine.make({
    outcomes: [Expired],
    start: (_input: undefined) => Would.make({}),
    states: { Would: step },
  })
  const exit = yield* Effect.exit(
    Machine.run(machine, {
      input: undefined,
      signals: Stream.empty,
      layer: Step.layer({ read: () => Effect.succeed(Answer.make({ value: 'x' })) }),
    }),
  )
  const text = failureText(exit)
  yield* expect({ namesWould: text.includes('Would'), namesFinite: text.includes('not finite') }).toEqual({
    namesWould: true,
    namesFinite: true,
  })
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
