/// <reference types="vitest/importMeta" />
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
import { TestClock } from 'effect/testing'
import { make, run, Service, wait, work } from '../Machine.js'
import { make as makeWorkflow } from '../Workflow.js'

const Answer = Schema.TaggedStruct('Answered', { value: Schema.String })
const Done = Schema.TaggedStruct('Done', { value: Schema.String })
const Tick = Schema.TaggedStruct('Tick', {})
const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
const Waiting = Schema.TaggedStruct('Waiting', {})
const Asking = Schema.TaggedStruct('Asking', {})

const AnswerTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/tests/AnswerDecision')
type AnswerTypeId = typeof AnswerTypeId

class Accepted extends Schema.TaggedClass<Accepted, { readonly brand: unique symbol }>()('Accepted', {
  value: Schema.String,
}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

class Refused extends Schema.TaggedClass<Refused, { readonly brand: unique symbol }>()('Refused', {
  reason: Schema.String,
}) {
  readonly [AnswerTypeId] = AnswerTypeId
}

class JudgeAnswer extends Schema.TaggedClass<JudgeAnswer, { readonly brand: unique symbol }>()('JudgeAnswer', {
  value: Schema.String,
}) {}

const answerDecision = makeWorkflow({
  name: 'test.answer_decision',
  command: JudgeAnswer,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: (answer) =>
    Match.value(answer.value.length > 0).pipe(
      Match.when(true, () => Result.succeed(Accepted.make({ value: answer.value }))),
      Match.when(false, () => Result.succeed(Refused.make({ reason: 'empty answer' }))),
      Match.exhaustive,
    ),
})

class Greeter extends Service<Greeter, {
  readonly greet: () => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Greeter') {}

const toDone = (value: string) => Done.make({ value })

const greeterMachine = make({
  outcomes: [Done],
  start: (_input: undefined) => Asking.make({}),
  states: {
    Asking: work(Asking, {
      run: () => Greeter.calls.greet(),
      answer: Answer,
      within: () => Duration.seconds(1),
      decide: { workflow: answerDecision, command: (_state, answer) => JudgeAnswer.make({ value: answer.value }) },
      on: {
        Accepted: (_state, decision) => toDone(decision.value),
        Refused: () => toDone(''),
        Undecodable: () => toDone(''),
        TimedOut: () => toDone(''),
      },
    }),
  },
})

const failureText = <A>(exit: Exit.Exit<A>) =>
  Exit.match(exit, { onSuccess: () => '', onFailure: (cause) => String(Cause.squash(cause)) })

const isDone = (outcome: typeof Done.Type, value: string): boolean => outcome.value === value

class LiveGreeter extends Schema.Class<LiveGreeter, { readonly brand: unique symbol }>('LiveGreeter')({
  prefix: Schema.String,
}) {
  greet() {
    return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
  }
}

class BoundGreeter extends Schema.Class<BoundGreeter, { readonly brand: unique symbol }>('BoundGreeter')({
  prefix: Schema.String,
}) {
  readonly greet = function(this: BoundGreeter) {
    return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
  }
}

const Staying = Schema.TaggedStruct('Staying', { marker: Schema.String })
const Choice = Schema.TaggedStruct('Choice', { marker: Schema.String })
const lateStreamMachine = make({
  outcomes: [Expired],
  start: (marker: string) => Staying.make({ marker }),
  states: {
    Staying: wait(Staying, {
      signals: [Choice],
      within: () => Duration.seconds(1),
      on: {
        Choice: (_state, fact) => Staying.make({ marker: fact.marker }),
        TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
      },
    }),
  },
})

const Count = Schema.TaggedStruct('Count', { n: Schema.Finite })
const Finished = Schema.TaggedStruct('Finished', { value: Schema.String })
const countMachine = make({
  outcomes: [Finished],
  start: (_input: undefined) => Count.make({ n: 0 }),
  states: {
    Count: wait(Count, {
      signals: [Tick],
      within: () => Duration.millis(100),
      on: {
        Tick: (state) => Count.make({ n: state.n + 1 }),
        TimedOut: (state) => Finished.make({ value: String(state.n) }),
      },
    }),
  },
})

const Sig = Schema.TaggedStruct('Sig', { beats: Schema.Int })
const Restarting = Schema.TaggedStruct('Restarting', { seen: Schema.Int })
const restartMachine = make({
  outcomes: [Expired],
  start: (_input: undefined) => Restarting.make({ seen: 0 }),
  states: {
    Restarting: wait(Restarting, {
      signals: [Sig],
      within: () => Duration.millis(100),
      on: {
        Sig: (state, sig) => Restarting.make({ seen: state.seen + sig.beats }),
        TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
      },
    }),
  },
})

const copiedServiceLayer = (realLayer: Layer.Layer<Greeter>) =>
  Effect.gen(function*() {
    const context = yield* Effect.scoped(Layer.build(realLayer))
    const sealedService = Context.get(context, Greeter)
    return Layer.succeedContext(Context.make(Greeter, Object.assign({}, sealedService)))
  })

const Hold = Schema.TaggedStruct('Hold', {})
const infiniteMachine = make({
  outcomes: [Expired],
  start: (isWait: boolean) => (isWait ? Waiting.make({}) : Hold.make({})),
  states: {
    Waiting: wait(Waiting, {
      signals: [],
      within: () => Duration.infinity,
      on: { TimedOut: (_state, fact) => Expired.make({ at: fact.at }) },
    }),
    Hold: wait(Hold, {
      signals: [],
      within: () => Duration.infinity,
      on: { TimedOut: (_state, fact) => Expired.make({ at: fact.at }) },
    }),
  },
})

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  it.effect.prop(
    '∀p_Run_=ReceiverBound',
    { of: [Schema.String], subject: run },
    (runMachine, [prefix]) =>
      Effect.map(
        runMachine(greeterMachine, {
          input: undefined,
          signals: Stream.empty,
          layer: Greeter.layer(BoundGreeter.make({ prefix })),
        }),
        (outcome) => isDone(outcome, `${prefix}-world`),
      ),
  )

  it.effect.prop(
    '∀p_Run_=PrototypeCopied',
    { of: [Schema.String], subject: run },
    (runMachine, [prefix]) =>
      Effect.map(
        runMachine(greeterMachine, {
          input: undefined,
          signals: Stream.empty,
          layer: Greeter.layer(LiveGreeter.make({ prefix })),
        }),
        (outcome) => isDone(outcome, `${prefix}-world`),
      ),
  )

  it.effect.prop(
    '∀v_Run_=ForgedLayerRefused',
    { of: [Schema.String], subject: run },
    (runMachine, [value]) =>
      Effect.gen(function*() {
        // Contract: only the sealed service value created by Greeter.layer is accepted.
        const realLayer = Greeter.layer(LiveGreeter.make({ prefix: value }))
        const forgedLayer = yield* copiedServiceLayer(realLayer)
        const accepted = yield* runMachine(greeterMachine, {
          input: undefined,
          signals: Stream.empty,
          layer: realLayer,
        })
        const refused = yield* Effect.exit(
          runMachine(greeterMachine, {
            input: undefined,
            signals: Stream.empty,
            layer: forgedLayer,
          }),
        )
        return isDone(accepted, `${value}-world`) && failureText(refused).includes('Machine.Service.layer')
      }),
  )

  it.effect.prop(
    '∀m_Run_=StreamDefectReported',
    { of: [Schema.String, Schema.String], subject: run },
    (runMachine, [marker, suffix]) => {
      const DefectWaiting = Schema.TaggedStruct('DefectWaiting', { marker: Schema.String })
      const defectMachine = make({
        outcomes: [Expired],
        start: (value: string) => DefectWaiting.make({ marker: value }),
        states: {
          DefectWaiting: wait(DefectWaiting, {
            signals: [],
            within: () => Duration.seconds(1),
            on: { TimedOut: (_state, fact) => Expired.make({ at: fact.at }) },
          }),
        },
      })
      return Effect.map(
        Effect.exit(
          runMachine(defectMachine, {
            input: marker,
            signals: Stream.fromEffect(
              Effect.die(new Error(`signal-stream-defect-${marker}-${suffix}`)),
            ),
            layer: Layer.empty,
          }),
        ),
        (exit) => failureText(exit).includes(`signal-stream-defect-${marker}-${suffix}`),
      )
    },
  )

  it.effect.prop(
    '∀m_Run_=LateStreamDefectReported',
    { of: [Schema.String, Schema.String], subject: run },
    (runMachine, [marker, suffix]) => {
      const message = `signal-stream-defect-after-signal-${marker}-${suffix}`
      const defect = Effect.die(new Error(message))
      const signal = Stream.make(Choice.make({ marker }))
      return Effect.map(
        Effect.forEach(
          [
            Stream.concat(signal, Stream.fromEffect(defect)),
            Stream.concat(signal, Stream.never).pipe(Stream.ensuring(defect)),
          ],
          (signals) => Effect.exit(runMachine(lateStreamMachine, { input: marker, signals, layer: Layer.empty })),
        ),
        (exits) => exits.every((exit) => failureText(exit).includes(message)),
      )
    },
  )

  it.effect.prop(
    '∀t_Run_=SelfTransitionRepeats',
    {
      of: [Schema.Literals([1, 2, 3, 4])],
      subject: run,
      cover: {
        single: [(target) => target === 1, 0.05],
        four: [(target) => target === 4, 0.05],
      },
    },
    (runMachine, [target]) =>
      Effect.map(
        runMachine(countMachine, {
          input: undefined,
          signals: Stream.fromIterable(Array.from({ length: target }, () => Tick.make({}))),
          layer: Layer.empty,
        }),
        (outcome) =>
          Match.value(outcome).pipe(
            Match.tag('Finished', (finished) => finished.value === String(target)),
            Match.exhaustive,
          ),
      ),
  )

  it.effect.prop(
    '∀d_Run_=DeadlineRestarts',
    {
      of: [Schema.Literals([1, 2, 5, 10, 20]), Schema.Int],
      subject: run,
      cover: {
        short: [(delay) => delay === 1, 0.05],
        long: [(delay) => delay === 20, 0.05],
      },
    },
    (runMachine, [delay, beats]) =>
      Effect.gen(function*() {
        const startedAt = yield* Clock.currentTimeMillis
        const outcome = yield* runMachine(restartMachine, {
          input: undefined,
          signals: Stream.fromEffect(
            TestClock.adjust(Duration.millis(delay)).pipe(Effect.as(Sig.make({ beats }))),
          ),
          layer: Layer.empty,
        })
        return outcome.at === startedAt + delay + 100
      }),
  )

  it.effect.prop(
    '∀w_Run_=InfiniteDeadlineNamesState',
    { of: [Schema.Boolean], subject: run },
    (runMachine, [isWait]) =>
      Effect.map(
        Effect.exit(
          runMachine(infiniteMachine, {
            input: isWait,
            signals: Stream.empty,
            layer: Layer.empty,
          }),
        ),
        (exit) => {
          const state = isWait ? 'Waiting' : 'Hold'
          const text = failureText(exit)
          return text.includes(state) && text.includes('not finite')
        },
      ),
  )

  it.effect.prop(
    '∀e_Run_=InterruptStopsStream',
    { of: [Schema.String], subject: run },
    (runMachine, [tag]) =>
      Effect.gen(function*() {
        const InterruptWaiting = Schema.TaggedStruct('InterruptWaiting', { marker: Schema.String })
        const InterruptSignal = Schema.TaggedStruct('InterruptSignal', { marker: Schema.String })
        const interruptMachine = make({
          outcomes: [Expired],
          start: (marker: string) => InterruptWaiting.make({ marker }),
          states: {
            InterruptWaiting: wait(InterruptWaiting, {
              signals: [InterruptSignal],
              within: () => Duration.seconds(1),
              on: {
                InterruptSignal: (_state, fact) => InterruptWaiting.make({ marker: fact.marker }),
                TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
              },
            }),
          },
        })
        const events: Array<string> = []
        const started = yield* Deferred.make<void>()
        const signals = Stream.concat(
          Stream.make(InterruptSignal.make({ marker: tag })),
          Stream.fromEffect(
            Effect.andThen(Deferred.succeed(started, undefined), Effect.never).pipe(
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  events.push(tag)
                })
              ),
            ),
          ),
        )
        const fiber = yield* Effect.forkChild(
          runMachine(interruptMachine, {
            input: tag,
            signals,
            layer: Layer.empty,
          }),
        )
        const reached = yield* Effect.raceFirst(
          Deferred.await(started).pipe(Effect.as(true)),
          Fiber.await(fiber).pipe(Effect.as(false)),
        )
        if (!reached) return false
        yield* Fiber.interrupt(fiber)
        return events.length === 1 && events[0] === tag
      }),
  )
}
