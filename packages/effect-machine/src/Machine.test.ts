import { Workflow } from '@systemfsoftware/effect-cell-types'
import { describe, it } from '@systemfsoftware/vitest'
import { Cause, DateTime, Deferred, Effect, Exit, Option, Ref, Result, Schema, Scope } from 'effect'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'
import * as HttpClient from 'effect/http/HttpClient'
import { TestClock } from 'effect/testing'
import {
  IdempotencyKey,
  type IdempotencyKeyType,
  Machine,
  SnapshotDecodeError,
  SnapshotVersionMismatchError,
  Transition,
} from './mod.js'

type HostField<A = unknown> = A
interface HostRequest {
  readonly url?: string
  readonly on: (event: 'close', listener: () => void) => void
}
interface HostResponse {
  readonly end: (body: string) => void
}
interface HostServer {
  readonly listen: (port: number, host: string, onListening: () => void) => void
  readonly address: () => HostField
  readonly close: (onClosed: () => void) => void
  readonly closeAllConnections: () => void
}
interface HostHttp {
  readonly createServer: (onRequest: (request: HostRequest, response: HostResponse) => void) => HostServer
}
interface HostProcess {
  readonly getBuiltinModule: (name: string) => HostField
}
const isHostObject = (candidate: HostField): candidate is object => typeof candidate === 'object' && candidate !== null
const isHostProcess = (candidate: HostField): candidate is HostProcess =>
  isHostObject(candidate) && 'getBuiltinModule' in candidate
const isHostHttp = (candidate: HostField): candidate is HostHttp =>
  isHostObject(candidate) && 'createServer' in candidate
const hostHttp = (): HostHttp => {
  const host: HostField = Reflect.get(globalThis, 'process')
  const loaded: HostField = isHostProcess(host) ? host.getBuiltinModule('node:http') : undefined
  if (!isHostHttp(loaded)) throw new Error('effect-machine tests need the node host http module')
  return loaded
}
const portOf = (address: HostField): number => {
  const port: HostField = isHostObject(address) ? Reflect.get(address, 'port') : undefined
  return typeof port === 'number' ? port : 0
}
const closeServer = (server: HostServer): Effect.Effect<void> =>
  Effect.callback((resume) => {
    server.closeAllConnections()
    server.close(() => resume(Effect.void))
  })
const listen = (
  onRequest: (request: HostRequest, response: HostResponse) => void,
): Effect.Effect<{ readonly server: HostServer; readonly origin: string }> =>
  Effect.callback((resume) => {
    const server = hostHttp().createServer(onRequest)
    server.listen(0, '127.0.0.1', () => {
      resume(Effect.succeed({ server, origin: `http://127.0.0.1:${portOf(server.address())}` }))
    })
  })

const countingOracle = () => {
  const answers = new Map<string, string>()
  return {
    executions: () => answers.size,
    answer: (request: HostRequest, response: HostResponse) => {
      const key = new URL(request.url ?? '/', 'http://host').searchParams.get('key') ?? ''
      answers.set(key, answers.get(key) ?? String(answers.size + 1))
      response.end(answers.get(key) ?? '')
    },
  }
}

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
const TimerEvents = {
  Sync: Schema.Struct({ type: Schema.Literal('Sync') }),
  Ignored: Schema.Struct({ type: Schema.Literal('Ignored') }),
}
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
          Machine.on('Sync', { decide: syncTimer }),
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
      Idle: () => Machine.on('Inc', { decide: increment }),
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
    yield* expect(result).toEqual({ _tag: 'Applied', state: 'Idle', context: { count: 2 } })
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

  it('Should_RestoreARichContext_When_TheSnapshotWasTakenDuringARead', function*({ expect }) {
    const gate = yield* Deferred.make<void>()
    const DatedStates = { Loading: Schema.Struct({ since: Schema.DateTimeUtc }), Ready: ReadyContext }
    const sumDates = Workflow.make({
      command: Schema.Struct({ context: DatedStates.Loading, value: Schema.Finite }),
      decision: Transition.directiveSchema(DatedStates),
      error: Schema.Never,
      decide: ({ context, value }) =>
        Result.succeed(Transition.to('Ready', { value: value + DateTime.toEpochMillis(context.since) })),
    })
    const datedMachine = Machine.finalize(
      Machine.wire(
        Machine.define({
          id: 'dated',
          version: 1,
          input: Schema.Struct({}),
          states: DatedStates,
          initial: 'Loading',
          final: ['Ready'],
          events: {},
          context: () => ({ since: DateTime.makeUnsafe(5000) }),
          onRejected: () => Effect.void,
        }),
        {
          Loading: () =>
            Machine.read({
              run: (context) => Effect.as(Deferred.await(gate), DateTime.toEpochMillis(context.since)),
              decide: sumDates,
            }),
        },
      ),
      { Ready: (context) => Result.succeed(context.value) },
    )
    const wire = yield* Effect.scoped(Effect.flatMap(Machine.spawn(datedMachine, {}), (actor) => actor.snapshot))
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const restored = yield* Machine.restore(datedMachine, wire)
        yield* Deferred.succeed(gate, undefined)
        return yield* restored.awaitFinal
      }),
    )
    yield* expect(result).toBe(10_000)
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

  it('Should_RefuseSnapshotIdentityMismatch_When_TheOuterOrEmbeddedIdentityDiffers', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        const wire = yield* actor.snapshot
        const crossMachine = yield* Effect.flip(Machine.restore(readMachine, wire))
        const relabelled = yield* Effect.flip(Machine.restore(readMachine, { ...wire, machineId: 'reader' }))
        const embeddedVersion = yield* Effect.flip(
          Machine.restore(timerMachine, {
            ...wire,
            snapshot: String(wire.snapshot).replace('"version":"1"', '"version":"2"'),
          }),
        )
        return [crossMachine.name, relabelled.name, embeddedVersion.name]
      }),
    )
    yield* expect(result).toEqual([
      'SnapshotVersionMismatchError',
      'SnapshotDecodeError',
      'SnapshotVersionMismatchError',
    ])
  })

  it('Should_RefuseASpreadDirective_When_ThePrivateBrandIsNotPresent', function*({ expect }) {
    const decoded = yield* Schema.decodeEffect(DecisionSchema)({ _tag: 'Done', context: { count: 1 } })
    yield* expect([decoded, { ...decoded }].map((directive) => Schema.is(DecisionSchema)(directive))).toEqual([
      true,
      false,
    ])
  })

  it('Should_EncodeADirectiveAsItsOwnState_When_StatesShareAContextShape', function*({ expect }) {
    const encoded = yield* Schema.encodeEffect(DecisionSchema)(Transition.to('Done', { count: 1 }))
    yield* expect(encoded).toEqual({ _tag: 'Done', context: { count: 1 } })
  })

  it('Should_CorrelateInterleavedReceipts_When_AnIgnoredEventAndSelfTransitionShareATimer', function*({ expect }) {
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(timerMachine, { at: 1000 })
        const receipts = yield* Effect.all([
          Effect.result(actor.send({ type: 'Ignored' })),
          Effect.result(actor.send({ type: 'Sync' })),
        ], { concurrency: 'unbounded' })
        yield* TestClock.adjust('2 seconds')
        const final = yield* actor.awaitFinal
        return { receipts, final }
      }),
    )
    yield* expect(result).toEqual({
      receipts: [
        Result.fail({ _tag: 'TransitionRejected', currentState: 'Waiting', event: { type: 'Ignored' } }),
        Result.succeed({ _tag: 'Applied', state: 'Waiting', context: { at: 1000 } }),
      ],
      final: 'timed-out',
    })
  })

  it('Should_ReturnTheFirstAnswer_When_TheMutationReplaysItsIdempotencyKey', function*({ expect }) {
    const oracle = countingOracle()
    const server = yield* Effect.acquireRelease(
      listen(oracle.answer),
      ({ server }) => closeServer(server),
    )
    const RemoteMutationStates = { Running: Schema.Struct({}), Done: Schema.Struct({ value: Schema.Finite }) }
    const remoteMutation = Machine.finalize(
      Machine.wire(
        Machine.define({
          id: 'remote-mutation',
          version: 1,
          input: Schema.Struct({}),
          states: RemoteMutationStates,
          initial: 'Running',
          final: ['Done'],
          events: {},
          context: () => ({}),
          onRejected: () => Effect.void,
        }),
        {
          Running: () =>
            Machine.mutate({
              idempotencyKey: () => IdempotencyKey.make('remote-operation'),
              run: (_context, key) =>
                HttpClient.get(`${server.origin}/?key=${encodeURIComponent(key)}`).pipe(
                  Effect.flatMap((response) => response.text),
                  Effect.map(Number),
                  Effect.orDie,
                ),
              onDone: (value) => Transition.to('Done', { value }),
            }),
        },
      ),
      { Done: (context) => Result.succeed(context.value) },
    )
    const run = Effect.scoped(Effect.provide(Machine.runUntilFinal(remoteMutation, {}), FetchHttpClient.layer))
    const first = yield* run
    const replayed = yield* run
    yield* expect({ first, replayed, executions: oracle.executions() }).toEqual({
      first: 1,
      replayed: 1,
      executions: 1,
    })
  })

  it('Should_InterruptAnInflightLoopbackRead_When_TheOwningScopeCloses', function*({ expect }) {
    const started = yield* Deferred.make<void>()
    const closed = yield* Deferred.make<void>()
    const server = yield* Effect.acquireRelease(
      listen((request) => {
        Effect.runSync(Deferred.succeed(started, undefined))
        request.on('close', () => Effect.runSync(Deferred.succeed(closed, undefined)))
      }),
      ({ server }) => closeServer(server),
    )
    const hangingMachine = Machine.finalize(
      Machine.wire(
        Machine.define({
          id: 'hanging-read',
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
              run: () => Effect.as(HttpClient.get(server.origin), 1),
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
    const scope = yield* Scope.make()
    const connected = Effect.provide(Machine.spawn(hangingMachine, {}), FetchHttpClient.layer)
    const actor = yield* Effect.provideService(connected, Scope.Scope, scope)
    yield* Deferred.await(started)
    yield* Scope.close(scope, Exit.void)
    yield* Deferred.await(closed)
    const stopped = yield* Effect.result(actor.send({ type: 'Inc' }))
    yield* expect(stopped).toEqual(Result.fail({ _tag: 'ActorStopped' }))
  })

  it('Should_RouteAFailureToOnRejected_When_TheTaskFailsAfterItsStateExited', function*({ expect }) {
    const rejections = yield* Ref.make<readonly string[]>([])
    const lateMachine = Machine.finalize(
      Machine.wire(
        Machine.define({
          id: 'late-read',
          version: 1,
          input: Schema.Struct({}),
          states: ReadStates,
          initial: 'Loading',
          final: ['Ready', 'Failed'],
          events: {},
          context: () => ({}),
          onRejected: (event) => Ref.update(rejections, (seen) => [...seen, `${event._tag}:${event.state}`]),
        }),
        {
          Loading: () =>
            Machine.entries(
              Machine.read({
                run: () => Effect.fail('late').pipe(Effect.delay('1 second')),
                decide: readWorkflow,
                onTaskError: () => Transition.to('Failed', { message: 'failed' }),
              }),
              Machine.after({
                name: 'leave-before-failure',
                at: () => 100,
                to: () => Transition.to('Ready', { value: 7 }),
              }),
            ),
        },
      ),
      {
        Ready: (context) => Result.succeed(context.value),
        Failed: (context) => Result.fail(context.message),
      },
    )
    const result = yield* Effect.scoped(
      Effect.gen(function*() {
        const actor = yield* Machine.spawn(lateMachine, {})
        yield* TestClock.adjust('100 millis')
        const output = yield* actor.awaitFinal
        yield* TestClock.adjust('1 second')
        yield* Effect.yieldNow
        return { output, rejections: yield* Ref.get(rejections) }
      }),
    )
    yield* expect(result).toEqual({ output: 7, rejections: ['LateTaskRejection:Loading'] })
  })

  it('Should_PreserveADefect_When_TheReadDies', function*({ expect }) {
    const boom = new Error('boom')
    const defectMachine = Machine.finalize(
      Machine.wire(
        Machine.define({
          id: 'defect-read',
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
          Loading: () => Machine.read({ run: () => Effect.die(boom), decide: readWorkflow }),
        },
      ),
      {
        Ready: (context) => Result.succeed(context.value),
        Failed: (context) => Result.fail(context.message),
      },
    )
    const defect = yield* Effect.scoped(Machine.runUntilFinal(defectMachine, {})).pipe(
      Effect.as(Result.succeed('completed')),
      Effect.catchCause((cause) => Effect.succeed(Cause.findDefect(cause))),
    )
    yield* expect(defect).toEqual(Result.succeed(boom))
  })
})
