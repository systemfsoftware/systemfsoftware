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

const answerDecision = makeWorkflow({
  command: Answer,
  decision: Schema.Union([Accepted, Refused]),
  error: Schema.Never,
  decide: (answer: typeof Answer.Type) =>
    Match.value(answer.value.length > 0).pipe(
      Match.when(true, () => Result.succeed(Accepted.make({ value: answer.value }))),
      Match.when(false, () => Result.succeed(Refused.make({}))),
      Match.exhaustive,
    ),
})

class Greeter extends Service<Greeter, {
  readonly greet: () => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Greeter') {}

class Step extends Service<Step, {
  readonly read: (n: number) => Effect.Effect<typeof Answer.Type, never>
}>()('@systemfsoftware/effect-machine/tests/Step') {}

const Asking = Schema.TaggedStruct('Asking', {})

const greeterMachine = make({
  outcomes: [Done, Failed],
  start: (_input: undefined) => Asking.make({}),
  states: {
    Asking: work(Asking, {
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

const waitingMachine = make({
  outcomes: [Expired],
  start: (_input: undefined) => Waiting.make({}),
  states: {
    Waiting: wait(Waiting, {
      signals: [Tick],
      within: () => Duration.seconds(1),
      on: {
        Tick: () => Expired.make({}),
        TimedOut: () => Expired.make({}),
      },
    }),
  },
})

const isDoneWith = (outcome: typeof Done.Type | typeof Failed.Type, value: string): boolean =>
  Match.value(outcome).pipe(
    Match.tag('Done', (done) => done.value === value),
    Match.tag('Failed', () => false),
    Match.exhaustive,
  )

class LiveGreeter extends Schema.Class<LiveGreeter, { readonly brand: unique symbol }>('LiveGreeter')({
  prefix: Schema.String,
}) {
  greet() {
    return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
  }
}

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  it.effect.prop(
    '∀p_Run_=ReceiverBound',
    { of: [Schema.String], subject: run },
    (runMachine, [prefix]) => {
      const live = {
        prefix,
        greet() {
          return Effect.succeed(Answer.make({ value: `${this.prefix}-world` }))
        },
      }
      return Effect.map(
        runMachine(greeterMachine, {
          input: undefined,
          signals: Stream.empty,
          layer: Greeter.layer(live),
        }),
        (outcome) => isDoneWith(outcome, `${prefix}-world`),
      )
    },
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
        (outcome) => isDoneWith(outcome, `${prefix}-world`),
      ),
  )

  it.effect.prop(
    '∀v_Run_=ForgedLayerRefused',
    { of: [Schema.String], subject: run },
    (runMachine, [value]) =>
      Effect.gen(function*() {
        const context = yield* Effect.scoped(
          Layer.build(Greeter.layer({ greet: () => Effect.succeed(Answer.make({ value })) })),
        )
        const forged = Layer.succeed(Greeter, Object.assign({}, Context.get(context, Greeter)))
        const exit = yield* Effect.exit(
          runMachine(greeterMachine, {
            input: undefined,
            signals: Stream.empty,
            layer: forged,
          }),
        )
        return failureText(exit).includes('Machine.Service.layer')
      }),
  )

  it.effect.prop(
    '∀m_Run_=StreamDefectReported',
    { of: [Schema.String], subject: run },
    (runMachine, [suffix]) =>
      Effect.map(
        Effect.exit(
          runMachine(waitingMachine, {
            input: undefined,
            signals: Stream.fromEffect(Effect.die(new Error(`signal-stream-defect-${suffix}`))),
            layer: Layer.empty,
          }),
        ),
        (exit) => failureText(exit).includes(`signal-stream-defect-${suffix}`),
      ),
  )

  it.effect.prop(
    '∀m_Run_=LateStreamDefectReported',
    { of: [Schema.String], subject: run },
    (runMachine, [suffix]) =>
      Effect.gen(function*() {
        const Staying = Schema.TaggedStruct('Staying', {})
        const Choice = Schema.TaggedStruct('Choice', {})
        const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
        const step = wait(Staying, {
          signals: [Choice],
          within: () => Duration.seconds(1),
          on: {
            Choice: () => Staying.make({}),
            TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
          },
        })
        const machine = make({
          outcomes: [Expired],
          start: (_input: undefined) => Staying.make({}),
          states: { Staying: step },
        })
        const exit = yield* Effect.exit(
          runMachine(machine, {
            input: undefined,
            signals: Stream.concat(
              Stream.make(Choice.make({})),
              Stream.fromEffect(Effect.die(new Error(`signal-stream-defect-after-signal-${suffix}`))),
            ),
            layer: Layer.empty,
          }),
        )
        return failureText(exit).includes(`signal-stream-defect-after-signal-${suffix}`)
      }),
  )

  it.effect.prop(
    '∀t_Run_=SelfTransitionRepeats',
    { of: [Schema.Int], subject: run },
    (runMachine, [raw]) => {
      const target = Math.abs(raw % 4)
      const Would = Schema.TaggedStruct('Would', { n: Schema.Finite })
      const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
      const Finished = Schema.TaggedStruct('Finished', { value: Schema.String })
      const runs: Array<number> = []
      const step = work(Would, {
        run: ({ n }) => Step.calls.read(n),
        answer: Answer,
        within: () => Duration.millis(100),
        decide: { workflow: answerDecision, command: (_state, answer) => answer },
        on: {
          Accepted: (_state, decision) =>
            Match.value(Number(decision.value) < target).pipe(
              Match.when(true, () => Would.make({ n: Number(decision.value) + 1 })),
              Match.when(false, () => Finished.make({ value: decision.value })),
              Match.exhaustive,
            ),
          Refused: () => Expired.make({ at: -1 }),
          Undecodable: () => Expired.make({ at: -2 }),
          TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
        },
      })
      const machine = make({
        outcomes: [Expired, Finished],
        start: (_input: undefined) => Would.make({ n: 0 }),
        states: { Would: step },
      })
      return Effect.map(
        runMachine(machine, {
          input: undefined,
          signals: Stream.empty,
          layer: Step.layer({
            read: (n) =>
              Effect.sync(() => {
                runs.push(n)
                return Answer.make({ value: String(n) })
              }),
          }),
        }),
        (outcome) =>
          Match.value(outcome).pipe(
            Match.tag(
              'Finished',
              (finished) =>
                finished.value === String(target) &&
                runs.length === target + 1 && runs.every((n, index) => n === index),
            ),
            Match.tag('Expired', () => false),
            Match.exhaustive,
          ),
      )
    },
  )

  it.effect.prop(
    '∀d_Run_=DeadlineRestarts',
    { of: [Schema.Int], subject: run },
    (runMachine, [raw]) =>
      Effect.gen(function*() {
        const delay = (Math.abs(raw) % 50) + 1
        const Wait = Schema.TaggedStruct('Wait', {})
        const Sig = Schema.TaggedStruct('Sig', {})
        const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
        const step = wait(Wait, {
          signals: [Sig],
          within: () => Duration.millis(100),
          on: {
            Sig: () => Wait.make({}),
            TimedOut: (_state, fact) => Expired.make({ at: fact.at }),
          },
        })
        const machine = make({
          outcomes: [Expired],
          start: (_input: undefined) => Wait.make({}),
          states: { Wait: step },
        })
        const startedAt = yield* Clock.currentTimeMillis
        const outcome = yield* runMachine(machine, {
          input: undefined,
          signals: Stream.fromEffect(
            TestClock.adjust(Duration.millis(delay)).pipe(Effect.as(Sig.make({}))),
          ),
          layer: Layer.empty,
        })
        return outcome.at === startedAt + delay + 100
      }),
  )

  it.effect.prop(
    '∀w_Run_=InfiniteDeadlineNamesState',
    { of: [Schema.Boolean], subject: run },
    (runMachine, [isWait]) => {
      const Wait = Schema.TaggedStruct('Wait', {})
      const Would = Schema.TaggedStruct('Would', {})
      const Expired = Schema.TaggedStruct('Expired', { at: Schema.Finite })
      const waitStep = wait(Wait, {
        signals: [],
        within: () => Duration.infinity,
        on: { TimedOut: (_state, fact) => Expired.make({ at: fact.at }) },
      })
      const workStep = work(Would, {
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
      const machine = make({
        outcomes: [Expired],
        start: (wait: boolean) =>
          Match.value(wait).pipe(
            Match.when(true, () => Wait.make({})),
            Match.when(false, () => Would.make({})),
            Match.exhaustive,
          ),
        states: { Wait: waitStep, Would: workStep },
      })
      return Effect.map(
        Effect.exit(
          runMachine(machine, {
            input: isWait,
            signals: Stream.empty,
            layer: Step.layer({ read: () => Effect.succeed(Answer.make({ value: 'x' })) }),
          }),
        ),
        (exit) => {
          const text = failureText(exit)
          const state = Match.value(isWait).pipe(
            Match.when(true, () => 'Wait'),
            Match.when(false, () => 'Would'),
            Match.exhaustive,
          )
          return text.includes(state) && text.includes('not finite')
        },
      )
    },
  )

  it.effect.prop(
    '∀e_Run_=InterruptStopsStream',
    { of: [Schema.String], subject: run },
    (runMachine, [tag]) =>
      Effect.gen(function*() {
        const events: Array<string> = []
        const started = yield* Deferred.make<void>()
        const signals = Stream.fromEffect(
          Effect.andThen(Deferred.succeed(started, undefined), Effect.never).pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                events.push(tag)
              })
            ),
          ),
        )
        const fiber = yield* Effect.forkChild(
          runMachine(waitingMachine, {
            input: undefined,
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
