import { Workflow } from '@systemfsoftware/effect-cell-types'
import { describe, it } from '@systemfsoftware/vitest'
import { Effect, Option, Result, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import {
  IdempotencyKey,
  type IdempotencyKeyType,
  Machine,
  SnapshotDecodeError,
  SnapshotVersionMismatchError,
  Transition,
} from './mod.js'

const IdleContext = Schema.Struct({ count: Schema.Finite })
const DoneContext = Schema.Struct({ count: Schema.Finite })
const States = { Idle: IdleContext, Done: DoneContext }
const Events = { Inc: Schema.Struct({ type: Schema.Literal('Inc') }) }
const DecisionSchema = Transition.directiveSchema(States)
const CommandSchema = Schema.Struct({ context: IdleContext, event: Events.Inc })

const increment = Workflow.make({
  command: CommandSchema,
  decision: DecisionSchema,
  error: Schema.Never,
  decide: ({ context }) => Result.succeed(Transition.to('Idle', { count: context.count + 1 })),
})

const LoadingContext = Schema.Struct({})
const ReadyContext = Schema.Struct({ value: Schema.Finite })
const ReadStates = { Loading: LoadingContext, Ready: ReadyContext, Failed: Schema.Struct({ message: Schema.String }) }
const readWorkflow = Workflow.make({
  command: Schema.Struct({ context: LoadingContext, value: Schema.Finite }),
  decision: Transition.directiveSchema(ReadStates),
  error: Schema.Never,
  decide: ({ value }) => Result.succeed(Transition.to('Ready', { value: value + 1 })),
})
const readMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'reader',
      version: 1,
      input: Schema.Struct({}),
      states: ReadStates,
      initial: 'Loading',
      final: ['Ready', 'Failed'],
      events: {},
      context: () => ({}),
      onRejected: () => Effect.void,
    }),
    {
      Loading: () =>
        Machine.read({
          run: () => Effect.succeed(41),
          decode: Schema.Finite,
          decide: readWorkflow,
          onTaskError: () => Transition.to('Failed', { message: 'failed' }),
        }),
    },
  ),
  {
    Ready: (context) => Result.succeed(context.value),
    Failed: (context) => Result.fail(context.message),
  },
)

const TimerStates = { Waiting: Schema.Struct({ at: Schema.Finite }), Done: Schema.Struct({}) }
const TimerEvents = { Sync: Schema.Struct({ type: Schema.Literal('Sync') }) }
const syncTimer = Workflow.make({
  command: Schema.Struct({ context: TimerStates.Waiting, event: TimerEvents.Sync }),
  decision: Transition.directiveSchema(TimerStates),
  error: Schema.Never,
  decide: ({ context }) => Result.succeed(Transition.to('Waiting', context)),
})
const timerMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'timer',
      version: 1,
      input: Schema.Struct({ at: Schema.Finite }),
      states: TimerStates,
      initial: 'Waiting',
      final: ['Done'],
      events: TimerEvents,
      context: (input) => ({ at: input.at }),
      onRejected: () => Effect.void,
    }),
    {
      Waiting: () =>
        Machine.entries(
          Machine.after({
            name: 'deadline',
            at: (context) => context.at,
            to: () => Transition.to('Done', {}),
          }),
          Machine.on('Sync', { event: TimerEvents.Sync, decide: syncTimer }),
        ),
    },
  ),
  {
    Done: () => Result.succeed('timed-out'),
  },
)

const machine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'counter',
      version: 1,
      input: Schema.Struct({ count: Schema.Finite }),
      states: States,
      initial: 'Idle',
      final: ['Done'],
      events: Events,
      context: (input) => ({ count: input.count }),
      onRejected: () => Effect.void,
    }),
    {
      Idle: () => Machine.on('Inc', { event: Events.Inc, decide: increment }),
    },
  ),
  {
    Done: (context) => Result.succeed(context.count),
  },
)

const MutationStates = { Running: Schema.Struct({}), Done: Schema.Struct({ key: IdempotencyKey }) }
const mutationMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'mutation',
      version: 1,
      input: Schema.Struct({}),
      states: MutationStates,
      initial: 'Running',
      final: ['Done'],
      events: {},
      context: () => ({}),
      onRejected: () => Effect.void,
    }),
    {
      Running: () =>
        Machine.mutate({
          idempotencyKey: () => IdempotencyKey.make('operation-1'),
          run: (_context, key): Effect.Effect<IdempotencyKeyType> => Effect.succeed(key),
          onDone: (key: IdempotencyKeyType) => Transition.to('Done', { key }),
        }),
    },
  ),
  { Done: (context) => Result.succeed(context.key) },
)

const NeverStates = { Waiting: Schema.Struct({}), Done: Schema.Struct({}) }
const neverTimerMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'never-timer',
      version: 1,
      input: Schema.Struct({}),
      states: NeverStates,
      initial: 'Waiting',
      final: ['Done'],
      events: {},
      context: () => ({}),
      onRejected: () => Effect.void,
    }),
    {
      Waiting: () =>
        Machine.after({
          name: 'never',
          at: () => Number.POSITIVE_INFINITY,
          to: () => Transition.to('Done', {}),
        }),
    },
  ),
  { Done: () => Result.succeed('unreachable') },
)

describe('controlled machine', () => {
  it('Should_EnterTheTerminalState_When_TheAfterTimerElapses', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        yield* TestClock.adjust('2 seconds')
        return yield* actor.awaitFinal
      }),
    )
    yield* expect(result).toBe('timed-out')
  })

  it('Should_FinishWithTheReadDecisionResult_When_TheInvokedReadCompletes', function*({ expect }) {
    const result = yield* Effect.scoped(Machine.runUntilFinal(readMachine, {}))
    yield* expect(result).toBe(42)
  })

  it('Should_ApplyASelfTransition_When_AnEventIsHandled', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(machine, { count: 1 })
        return yield* actor.send({ type: 'Inc' }).pipe(Effect.timeout('1 second'))
      }),
    )
    yield* expect({ state: result.state, context: result.context }).toEqual({ state: 'Idle', context: { count: 2 } })
  })

  it('Should_PassTheIdempotencyKey_When_MutationRuns', function*({ expect }) {
    const result = yield* Effect.scoped(Machine.runUntilFinal(mutationMachine, {}))
    yield* expect(result).toBe('operation-1')
  })

  it('Should_StopTheActor_When_TheOwningScopeCloses', function*({ expect }) {
    const actor = yield* Effect.scoped(Machine.spawn(machine, { count: 0 }))
    const result = yield* Effect.result(actor.send({ type: 'Inc' }))
    yield* expect(result).toEqual(Result.fail({ _tag: 'ActorStopped' }))
  })

  it('Should_NotFireANonFiniteDeadline_When_TheClockAdvances', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(neverTimerMachine, {})
        yield* TestClock.adjust('1 day')
        return yield* Effect.timeoutOption(actor.awaitFinal, 0)
      }),
    )
    yield* expect(result).toEqual(Option.none())
  })

  it('Should_RestoreANativeSnapshot_When_TheEnvelopeAndIdentityMatch', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        const wire = yield* actor.snapshot
        const restored = yield* Machine.restore(timerMachine, wire)
        yield* restored.send({ type: 'Sync' })
        yield* TestClock.adjust('2 seconds')
        return yield* restored.awaitFinal
      }),
    )
    yield* expect(result).toBe('timed-out')
  })

  it('Should_RefuseAMismatchedSnapshotVersion_When_Restoring', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        const wire = yield* actor.snapshot
        return yield* Effect.result(Machine.restore(timerMachine, { ...wire, version: 2 }))
      }),
    )
    yield* expect(result).toSatisfy(
      (value) =>
        Result.match(value, {
          onFailure: (error) => Schema.is(SnapshotVersionMismatchError)(error),
          onSuccess: () => false,
        }),
      'snapshot version mismatch is a tagged failure',
    )
  })

  it('Should_RefuseACorruptNativeSnapshot_When_Restoring', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        const wire = yield* actor.snapshot
        return yield* Effect.result(Machine.restore(timerMachine, { ...wire, snapshot: '{}' }))
      }),
    )
    yield* expect(result).toSatisfy(
      (value) =>
        Result.match(value, {
          onFailure: (error) => Schema.is(SnapshotDecodeError)(error),
          onSuccess: () => false,
        }),
      'a corrupt native snapshot is a tagged decode failure',
    )
  })
})
