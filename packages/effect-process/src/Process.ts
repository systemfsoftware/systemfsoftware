import { Cause, Clock, Context, Duration, Effect, Exit, Fiber, Match, Option, Schema, type Scope } from 'effect'
import { dual } from 'effect/Function'
import {
  type Actor as XStateActor,
  type AnyActorLogic,
  type AsyncActorLogic,
  type AsyncLogicArgs,
  createActor,
  createAsyncLogic,
  type EventObject,
  type InputFrom,
  type LogicalTimer,
  type TimerKey,
} from 'xstate'
import { restoreActor } from 'xstate/persist'
import { EffectFailure } from './Errors.js'
import {
  type Committed,
  OperationKey,
  ProcessId,
  type ProcessPhase,
  type ProcessSnapshot,
  type Reconciled,
  type StoreVersion,
  type Unknown,
  type Unresolved,
  type VersionedProcessSnapshot,
} from './ProcessSnapshot.js'
import { type ProcessStoreContract, SnapshotMismatch, type StaleSnapshot } from './ProcessStore.js'

const EffectLogicSource = Symbol.for('@systemfsoftware/effect-process/EffectLogicSource')

export interface EffectSourceArgs<I> {
  readonly input: I
}

export interface EffectLogicConfig<A, I, E, R> {
  readonly id?: string | undefined
  readonly schemas?: { readonly input: Schema.Decoder<I> } | undefined
  readonly effect: (args: EffectSourceArgs<I>) => Effect.Effect<A, E, R>
}

interface EffectSource<I, A, E, R> {
  readonly id: string | undefined
  readonly inputSchema: Schema.Decoder<I> | undefined
  readonly effect: (args: EffectSourceArgs<I>) => Effect.Effect<A, E, R>
}

export type EffectLogic<A, E, I, R> = AsyncActorLogic<A, I> & {
  readonly [EffectLogicSource]: EffectSource<I, A, E, R>
}
export type EffectActorLogic<A, E, I, R> = EffectLogic<A, E, I, R>

const normalizeLogic = <A, I, E, R>(
  source: Effect.Effect<A, E, R> | EffectLogicConfig<A, I, E, R>,
): EffectLogicConfig<A, I, E, R> => Effect.isEffect(source) ? { effect: () => source } : source

const asyncId = (id: string | undefined) => id === undefined ? {} : { id }

export function createEffectLogic<A, E, R>(effect: Effect.Effect<A, E, R>): EffectLogic<A, E, undefined, R>
export function createEffectLogic<A, I, E, R>(
  config: EffectLogicConfig<A, I, E, R>,
): EffectLogic<A, E, I, R>
export function createEffectLogic<A, I, E, R>(
  source: Effect.Effect<A, E, R> | EffectLogicConfig<A, I, E, R>,
): EffectLogic<A, E, I, R> {
  const config = normalizeLogic(source)
  const logic = createAsyncLogic<A, I>({
    ...asyncId(config.id),
    run: () => Promise.reject(new Error('Effect logic must be started by Process.make')),
  })
  return Object.assign(logic, {
    [EffectLogicSource]: {
      id: config.id,
      inputSchema: config.schemas?.input,
      effect: config.effect,
    },
  })
}

export type RequirementsFrom<T> = T extends EffectLogic<infer _A, infer _E, infer _I, infer R> ? R : never

export type PersistedActorSnapshot<TLogic extends AnyActorLogic> = ReturnType<
  XStateActor<TLogic>['getPersistedSnapshot']
>

export interface EffectActorOptions<TLogic extends AnyActorLogic> {
  readonly input?: InputFrom<TLogic>
  readonly snapshot?: PersistedActorSnapshot<TLogic>
}

const isEffectLogic = <A, E, I, R>(logic: AnyActorLogic): logic is EffectLogic<A, E, I, R> => EffectLogicSource in logic

interface EffectXStateClock {
  readonly now: () => number
  readonly setTimeout: (fn: () => void, timeout: number) => Fiber.Fiber<void>
  readonly clearTimeout: (fiber: Fiber.Fiber<void>) => void
}

const xstateClock = <R>(context: Context.Context<R>): EffectXStateClock => {
  const clock = Context.get(context, Clock.Clock)
  return {
    now: () => clock.currentTimeMillisUnsafe(),
    setTimeout: (fn, timeout) =>
      Effect.runForkWith(context)(Effect.andThen(Effect.sleep(Duration.millis(timeout)), Effect.sync(fn))),
    clearTimeout: (fiber) => {
      fiber.interruptUnsafe()
    },
  }
}

type TimerEvent = EventObject & {
  readonly delay?: number | undefined
  readonly stateId?: string | undefined
}

const timerEventIdentity = (event: TimerEvent): TimerEvent => {
  if (event.type === 'xstate.after') {
    return { type: event.type, delay: event.delay, stateId: event.stateId }
  }
  return { type: event.type, stateId: event.stateId }
}

const occurrence = (timer: LogicalTimer) => {
  if (timer.occurrence === undefined) return {}
  return { occurrence: timer.occurrence }
}

const timerKeyWithoutId = (timer: LogicalTimer): TimerKey => {
  if (timer.seq !== undefined) return { seq: timer.seq, ...occurrence(timer) }
  return { event: timerEventIdentity(timer.event), ...occurrence(timer) }
}

const timerKey = (timer: LogicalTimer): TimerKey => {
  if (timer.id !== undefined) return { id: timer.id, ...occurrence(timer) }
  return timerKeyWithoutId(timer)
}

const eventTimerKeyId = (key: Extract<TimerKey, { readonly event: EventObject }>): string => {
  const event = timerEventIdentity(key.event)
  return `event:${event.type}:${String(event.delay)}:${String(event.stateId)}:${String(key.occurrence)}`
}

const timerKeyIdWithoutId = (key: Exclude<TimerKey, { readonly id: string }>): string => {
  if ('seq' in key) return `seq:${key.seq}:${String(key.occurrence)}`
  return eventTimerKeyId(key)
}

const timerKeyId = (key: TimerKey): string => {
  if ('id' in key) return `id:${key.id}:${String(key.occurrence)}`
  return timerKeyIdWithoutId(key)
}

type WithTimers = { readonly timers?: readonly LogicalTimer[] }
const withTimers = <T extends object>(value: T): T & WithTimers => value

const persistWithDeadlines = (actor: XStateActor<AnyActorLogic>): void => {
  const persist = actor.getPersistedSnapshot.bind(actor)
  actor.getPersistedSnapshot = (options) => {
    const persisted = persist(options)
    const scheduled = new Map(
      Object.values(actor.system.getSnapshot()._scheduledTimers)
        .filter((entry) => entry.source === actor)
        .map((entry) => [timerKeyId(entry.key), entry.scheduledAt] as const),
    )
    const timers = withTimers(persisted).timers?.map((timer) => ({
      ...timer,
      scheduledAt: scheduled.get(timerKeyId(timerKey(timer))),
    }))
    return Object.assign(persisted, { timers })
  }
}

const restoreDeadline = (
  actor: XStateActor<AnyActorLogic>,
  timer: LogicalTimer,
  now: number,
): void => {
  if (timer.scheduledAt === undefined) return
  const remaining = Math.max(0, timer.scheduledAt + timer.delay - now)
  actor.system.scheduler.schedule(actor, timerKey(timer), remaining)
}

const restoreDeadlines = (
  actor: XStateActor<AnyActorLogic>,
  timers: readonly LogicalTimer[],
  now: number,
): void => {
  for (const timer of timers) restoreDeadline(actor, timer, now)
}

const runEffect = <A, E, R>(
  context: Context.Context<R>,
  effect: Effect.Effect<A, E, R>,
  signal: AbortSignal,
): Promise<A> => {
  const fiber = Effect.runForkWith(context)(effect)
  const interrupt = (): void => {
    fiber.interruptUnsafe()
  }
  signal.addEventListener('abort', interrupt, { once: true })
  return Effect.runPromise(Fiber.await(fiber)).then((exit) => {
    if (Exit.isSuccess(exit)) return exit.value
    throw EffectFailure.make({ cause: exit.cause, message: Cause.pretty(exit.cause) })
  }).finally(() => signal.removeEventListener('abort', interrupt))
}

const effectLogic = <I, A, E, R>(
  logic: EffectLogic<A, E, I, R>,
  context: Context.Context<R>,
  pending: Set<Promise<void>>,
): AsyncActorLogic<A, I> => {
  const source = logic[EffectLogicSource]
  return createAsyncLogic<A, I>({
    ...asyncId(source.id),
    run: (args: AsyncLogicArgs<A, I>) => {
      const program: Effect.Effect<A, E | Schema.SchemaError, R> = source.inputSchema === undefined
        ? source.effect({ input: args.input })
        : Effect.flatMap(
          Schema.decodeUnknownEffect(source.inputSchema)(args.input),
          (input) => source.effect({ input }),
        )
      const promise = runEffect(context, program, args.signal)
      const settled = promise.then(() => undefined, () => undefined)
      pending.add(settled)
      void settled.finally(() => pending.delete(settled))
      return promise
    },
  })
}

const resolveLogic = <A, E, I, R>(
  logic: AnyActorLogic,
  context: Context.Context<R>,
  pending: Set<Promise<void>>,
): AnyActorLogic => isEffectLogic<A, E, I, R>(logic) ? effectLogic(logic, context, pending) : logic

const inputOption = <I>(input: I | undefined) => {
  if (input === undefined) return {}
  return { input }
}

const actorInput = <TLogic extends AnyActorLogic>(options?: EffectActorOptions<TLogic>) => {
  if (options === undefined) return {}
  return inputOption(options.input)
}

const actorSnapshotOption = <TLogic extends AnyActorLogic>(options?: EffectActorOptions<TLogic>) => {
  if (options === undefined) return undefined
  return options.snapshot
}

const create = (
  logic: AnyActorLogic,
  options: EffectActorOptions<AnyActorLogic> | undefined,
  clock: EffectXStateClock,
): XStateActor<AnyActorLogic> => {
  const snapshot = actorSnapshotOption(options)
  if (snapshot === undefined) return createActor(logic, { ...actorInput(options), clock })
  return restoreActor(logic, snapshot, { clock })
}

const copyDeadlineTimers = (snapshot: PersistedActorSnapshot<AnyActorLogic>): readonly LogicalTimer[] =>
  (withTimers(snapshot).timers ?? []).map((timer) => ({ ...timer }))

const deadlineTimers = (
  options: EffectActorOptions<AnyActorLogic> | undefined,
): readonly LogicalTimer[] | undefined => {
  const snapshot = actorSnapshotOption(options)
  if (snapshot === undefined) return undefined
  return copyDeadlineTimers(snapshot)
}

const makeImpl = <A, E, I, R>(
  logic: AnyActorLogic,
  options?: EffectActorOptions<AnyActorLogic>,
): Effect.Effect<XStateActor<AnyActorLogic>, never, R | Scope.Scope> => {
  const pending = new Set<Promise<void>>()
  return Effect.acquireRelease(
    Effect.map(Effect.context<R>(), (context) => {
      const resolved = resolveLogic<A, E, I, R>(logic, context, pending)
      const clock = xstateClock(context)
      const deadlines = deadlineTimers(options)
      const actor = create(resolved, options, clock)
      persistWithDeadlines(actor)
      actor.start()
      if (deadlines !== undefined) restoreDeadlines(actor, deadlines, clock.now())
      return actor
    }),
    (actor) =>
      Effect.suspend(() => {
        actor.stop()
        return Effect.promise(() => Promise.all(pending)).pipe(Effect.asVoid)
      }),
  )
}

const isActorLogic = (value: object): boolean => 'transition' in value

const isObject = (value: unknown): value is object => value !== null && typeof value === 'object'
const isLogicArgument = (value: unknown): value is AnyActorLogic => isObject(value) && isActorLogic(value)
const dataFirst = (args: IArguments): boolean => args.length > 0 && isLogicArgument(args[0])

export const make: {
  <TLogic extends AnyActorLogic>(
    options?: EffectActorOptions<TLogic>,
  ): (logic: TLogic) => Effect.Effect<XStateActor<TLogic>, never, RequirementsFrom<TLogic> | Scope.Scope>
  <TLogic extends AnyActorLogic>(
    logic: TLogic,
    options?: EffectActorOptions<TLogic>,
  ): Effect.Effect<XStateActor<TLogic>, never, RequirementsFrom<TLogic> | Scope.Scope>
} = dual(dataFirst, makeImpl)

export type { Committed, Reconciled, Unknown, Unresolved }
export type ProcessOutcome<A> = Committed<A> | Unknown
export type Reconciliation<A> = Reconciled<A> | Unresolved

type RunEffect<A, E, R> = Effect.Effect<
  ProcessOutcome<A>,
  E | StaleSnapshot | SnapshotMismatch | Schema.SchemaError,
  R
>

export interface RunOperation<A, E, R> {
  readonly store: ProcessStoreContract
  readonly processId: ProcessId
  readonly operationKey: OperationKey
  readonly schemaVersion: string
  readonly machineVersion: string
  readonly outcome: Schema.Codec<A>
  readonly effect: Effect.Effect<A, E, R>
  readonly reconcile?: ((operationKey: OperationKey) => Effect.Effect<Reconciliation<A>, E, R>) | undefined
  readonly snapshot?: ProcessSnapshot['snapshot']
  readonly deadline?: number | undefined
}

type WriteOperation<A> = Pick<
  RunOperation<A, never, never>,
  'store' | 'processId' | 'operationKey' | 'schemaVersion' | 'machineVersion' | 'outcome' | 'snapshot' | 'deadline'
>

const outcomeField = (outcome: ProcessSnapshot['outcome']) => {
  if (outcome === undefined) return {}
  return { outcome }
}

const deadlineField = (deadline: number | undefined) => {
  if (deadline === undefined) return {}
  return { deadline }
}

const snapshotOf = <A>(
  input: WriteOperation<A>,
  phase: ProcessPhase,
  outcome?: ProcessSnapshot['outcome'],
): ProcessSnapshot => ({
  processId: input.processId,
  operationKey: input.operationKey,
  schemaVersion: input.schemaVersion,
  machineVersion: input.machineVersion,
  phase,
  snapshot: input.snapshot,
  ...outcomeField(outcome),
  ...deadlineField(input.deadline),
})

const write = <A>(
  input: WriteOperation<A>,
  phase: ProcessPhase,
  expected: Option.Option<StoreVersion>,
  outcome?: ProcessSnapshot['outcome'],
): Effect.Effect<StoreVersion, StaleSnapshot> =>
  input.store.compareAndSwap({
    processId: input.processId,
    expected,
    snapshot: snapshotOf(input, phase, outcome),
  })

const committed = <A>(value: A): ProcessOutcome<A> => ({ _tag: 'Committed', value })
const unknown = <A>(operationKey: OperationKey): ProcessOutcome<A> => ({ _tag: 'Unknown', operationKey })

const commit = <A>(
  input: WriteOperation<A>,
  version: StoreVersion,
  value: A,
): Effect.Effect<ProcessOutcome<A>, Schema.SchemaError | StaleSnapshot> =>
  Schema.encodeUnknownEffect(input.outcome)(value).pipe(
    Effect.flatMap((outcome) => write(input, 'committed', Option.some(version), outcome)),
    Effect.map(() => committed(value)),
  )

const stopUnknown = <A>(
  input: WriteOperation<A>,
  version: StoreVersion,
): Effect.Effect<ProcessOutcome<A>, StaleSnapshot> =>
  Effect.as(write(input, 'unknown', Option.some(version)), unknown<A>(input.operationKey))

const finishReconciliation = <A>(
  input: WriteOperation<A>,
  version: StoreVersion,
  result: Reconciliation<A>,
): Effect.Effect<ProcessOutcome<A>, StaleSnapshot | Schema.SchemaError> =>
  Match.value(result).pipe(
    Match.tag('Reconciled', (reconciled) => commit(input, version, reconciled.value)),
    Match.tag('Unresolved', () => stopUnknown(input, version)),
    Match.exhaustive,
  )

const reconcilePending = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): RunEffect<A, E, R> => {
  const reconcile = input.reconcile
  if (reconcile === undefined) return stopUnknown(input, current.version)
  return write(input, 'reconciling', Option.some(current.version)).pipe(
    Effect.flatMap((version) =>
      Effect.flatMap(reconcile(input.operationKey), (result) => finishReconciliation(input, version, result))
    ),
  )
}

const recoverCurrent = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): RunEffect<A, E, R> =>
  Effect.suspend((): RunEffect<A, E, R> => {
    switch (current.snapshot.phase) {
      case 'unknown':
        return Effect.succeed(unknown<A>(input.operationKey))
      case 'committed': {
        const decoded: Effect.Effect<A, Schema.SchemaError> = Schema.decodeUnknownEffect(input.outcome)(
          current.snapshot.outcome,
        )
        return decoded.pipe(Effect.map((value) => committed(value)))
      }
      case 'accepted':
      case 'issued':
      case 'reconciling':
        return reconcilePending(input, current)
    }
  })

const sameOperation = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): boolean => input.operationKey === current.snapshot.operationKey

const sameDefinition = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): boolean =>
  input.schemaVersion === current.snapshot.schemaVersion && input.machineVersion === current.snapshot.machineVersion

const sameRecoveryIdentity = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): boolean => sameOperation(input, current) && sameDefinition(input, current)

const recovered = <A, E, R>(
  input: RunOperation<A, E, R>,
  current: VersionedProcessSnapshot,
): RunEffect<A, E, R> => {
  if (sameRecoveryIdentity(input, current)) return recoverCurrent(input, current)
  return Effect.fail(SnapshotMismatch.make({
    processId: input.processId,
    expectedOperationKey: input.operationKey,
    actualOperationKey: current.snapshot.operationKey,
    expectedSchemaVersion: input.schemaVersion,
    actualSchemaVersion: current.snapshot.schemaVersion,
    expectedMachineVersion: input.machineVersion,
    actualMachineVersion: current.snapshot.machineVersion,
  }))
}

const execute = <A, E, R>(input: RunOperation<A, E, R>, version: StoreVersion): RunEffect<A, E, R> =>
  Effect.flatMap(input.effect, (value) => commit(input, version, value))

const start = <A, E, R>(input: RunOperation<A, E, R>): RunEffect<A, E, R> =>
  Effect.matchEffect(write(input, 'issued', Option.none()), {
    onFailure: () => Effect.suspend(() => run(input)),
    onSuccess: (version) => execute(input, version),
  })

export const run = <A, E, R>(
  input: RunOperation<A, E, R>,
): RunEffect<A, E, R> =>
  Effect.flatMap(input.store.read(input.processId), (current) =>
    Option.match(current, {
      onNone: () => start(input),
      onSome: (existing) => recovered(input, existing),
    }))
