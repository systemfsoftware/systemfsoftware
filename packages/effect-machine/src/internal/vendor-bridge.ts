import {
  causeFromError,
  createEffectActor,
  createEffectLogic,
  createSnapshotCodec,
  type EffectActor,
  type EffectActorLogic,
  SnapshotCodecError,
} from '@xstate/effect'
import { type Cause, Effect, Schema } from 'effect'
import { type AnyActorLogic, type AnyStateMachine, setup, type Snapshot } from 'xstate'
import type { RuntimeValue, UnknownInput } from '../RuntimeValue.js'
import { unchecked } from './unchecked.js'

/** @internal */
export interface BridgeTransition {
  readonly target: string
  readonly context?: RuntimeValue
}

/** @internal */
export type BridgeTransitionFn = (
  context: RuntimeValue,
  event: RuntimeValue,
) => BridgeTransition | undefined

/** @internal */
export interface BridgeInvoke {
  readonly id: string
  readonly run: (context: RuntimeValue) => Effect.Effect<RuntimeValue, RuntimeValue, RuntimeValue>
  readonly onDone?: BridgeTransitionFn
  readonly onError?: BridgeTransitionFn
}

/** @internal */
export interface BridgeTimer {
  readonly name: string
  readonly delay: (context: RuntimeValue) => number
  readonly transition: BridgeTransitionFn
}

/** @internal */
export interface BridgeState {
  readonly final: boolean
  readonly finalOutput?: (context: RuntimeValue) => RuntimeValue
  readonly on?: Readonly<Record<string, BridgeTransitionFn>>
  readonly after?: readonly BridgeTimer[]
  readonly invoke?: readonly BridgeInvoke[]
}

/** @internal */
export interface BridgeMachineDescriptor {
  readonly id: string
  readonly version: number
  readonly initial: string
  readonly context: Record<string, RuntimeValue>
  readonly states: Readonly<Record<string, BridgeState>>
}

/** @internal */
export interface BridgeMachine {
  readonly __bridgeMachine: symbol
  readonly id: string
  readonly version: number
  readonly machine: AnyStateMachine & { readonly version: string }
}

/** @internal */
export interface BridgeReceipt {
  readonly event: RuntimeValue
  readonly snapshot: BridgeSnapshot
  readonly snapshotRef: RuntimeValue
}

/** @internal */
export interface BridgeSnapshot {
  readonly status: string
  readonly value: RuntimeValue
  readonly context: RuntimeValue
  readonly output: RuntimeValue
  readonly error: RuntimeValue
}

/** @internal */
export interface PersistedSnapshot {
  readonly status: Snapshot<UnknownInput>['status']
  readonly value: RuntimeValue
  readonly context: RuntimeValue
  readonly children: Readonly<Record<string, RuntimeValue>>
  readonly timers: readonly RuntimeValue[]
  readonly machine: { readonly id: string; readonly version: string }
}

/** @internal */
export interface SnapshotPayload {
  readonly context: RuntimeValue
  readonly children: Readonly<Record<string, RuntimeValue>>
}

/** @internal */
export interface BridgeActor {
  send(event: RuntimeValue): void
  stop(): void
  getSnapshot(): BridgeSnapshot
  getSnapshotRef(): RuntimeValue
  getPersistedSnapshot(): PersistedSnapshot
  onTransaction(observer: (receipt: BridgeReceipt) => void): () => void
  onSettled(observer: (snapshot: BridgeSnapshot) => void): () => void
}

const bridgeMachineBrand: unique symbol = Symbol('effect-machine/BridgeMachine')

const isObject = (value: RuntimeValue): value is object => typeof value === 'object' && value !== null

const recordOf = (value: RuntimeValue): Record<string, RuntimeValue> =>
  isObject(value) ? unchecked<Record<string, RuntimeValue>>(value) : {}

const propertyOf = (value: RuntimeValue, key: string): RuntimeValue => recordOf(value)[key]

const statusOf = (value: RuntimeValue): string => {
  const status = propertyOf(value, 'status')
  return typeof status === 'string' ? status : 'active'
}

const invokeTransition = (transition: BridgeTransitionFn | undefined): RuntimeValue =>
  transition === undefined
    ? undefined
    : ({ context, event }: { readonly context: RuntimeValue; readonly event: RuntimeValue }) =>
      transition(context, event)

interface BridgeBuildState {
  readonly actors: Record<string, EffectActorLogic<RuntimeValue, RuntimeValue, RuntimeValue, RuntimeValue>>
  readonly delays: Record<string, (args: { readonly context: RuntimeValue }) => number>
  actorIndex: number
}

const finalStateConfig = (state: BridgeState): Record<string, RuntimeValue> => ({
  type: 'final',
  output: state.finalOutput === undefined
    ? undefined
    : ({ context }: { readonly context: RuntimeValue }) => state.finalOutput?.(context),
})

const onConfigOf = (state: BridgeState): Record<string, RuntimeValue> => {
  const entries = Object.entries(state.on ?? {}).map((
    [eventKey, transition],
  ) => [eventKey, invokeTransition(transition)])
  return unchecked<Record<string, RuntimeValue>>(Object.fromEntries(entries))
}

const afterConfigOf = (
  state: BridgeState,
  delays: Record<string, (args: { readonly context: RuntimeValue }) => number>,
): Record<string, RuntimeValue> => {
  const entries = (state.after ?? []).map((timer) => {
    delays[timer.name] = ({ context }) => timer.delay(context)
    return [timer.name, invokeTransition(timer.transition)]
  })
  return unchecked<Record<string, RuntimeValue>>(Object.fromEntries(entries))
}

const withDone = (config: Record<string, RuntimeValue>, inv: BridgeInvoke): Record<string, RuntimeValue> =>
  inv.onDone === undefined ? config : { ...config, onDone: invokeTransition(inv.onDone) }

const withError = (config: Record<string, RuntimeValue>, inv: BridgeInvoke): Record<string, RuntimeValue> =>
  inv.onError === undefined ? config : { ...config, onError: invokeTransition(inv.onError) }

const logicOf = (
  inv: BridgeInvoke,
  build: BridgeBuildState,
): { readonly actorKey: string; readonly config: Record<string, RuntimeValue> } => {
  const actorKey = `invoke${build.actorIndex++}`
  const logic = createEffectLogic({
    effect: ({ input }: { readonly input: RuntimeValue }) => inv.run(input),
  })
  build.actors[actorKey] = logic
  const base: Record<string, RuntimeValue> = {
    id: inv.id,
    src: actorKey,
    input: ({ context }: { readonly context: RuntimeValue }) => context,
  }
  return { actorKey, config: withError(withDone(base, inv), inv) }
}

const invokeConfigsOf = (
  state: BridgeState,
  build: BridgeBuildState,
): readonly Record<string, RuntimeValue>[] => (state.invoke ?? []).map((inv) => logicOf(inv, build).config)

const withOn = (config: Record<string, RuntimeValue>, on: Record<string, RuntimeValue>): Record<string, RuntimeValue> =>
  Object.keys(on).length === 0 ? config : { ...config, on }

const withAfter = (
  config: Record<string, RuntimeValue>,
  after: Record<string, RuntimeValue>,
): Record<string, RuntimeValue> => Object.keys(after).length === 0 ? config : { ...config, after }

const withInvoke = (
  config: Record<string, RuntimeValue>,
  invoke: readonly Record<string, RuntimeValue>[],
): Record<string, RuntimeValue> => invoke.length === 0 ? config : { ...config, invoke: [...invoke] }

const activeStateConfigOf = (state: BridgeState, build: BridgeBuildState): Record<string, RuntimeValue> => {
  const config = withOn({}, onConfigOf(state))
  return withInvoke(withAfter(config, afterConfigOf(state, build.delays)), invokeConfigsOf(state, build))
}

const stateConfigOf = (state: BridgeState, build: BridgeBuildState): Record<string, RuntimeValue> =>
  state.final ? finalStateConfig(state) : activeStateConfigOf(state, build)

/** @internal */
export const createBridgeMachine = (descriptor: BridgeMachineDescriptor): BridgeMachine => {
  const build: BridgeBuildState = { actors: {}, delays: {}, actorIndex: 0 }
  const states = Object.fromEntries(
    Object.entries(descriptor.states).map(([stateName, state]) => [stateName, stateConfigOf(state, build)]),
  )
  const machine = setup({
    actors: build.actors,
    delays: build.delays,
  }).createMachine({
    id: descriptor.id,
    version: String(descriptor.version),
    initial: descriptor.initial,
    context: descriptor.context,
    states,
  })
  return {
    __bridgeMachine: bridgeMachineBrand,
    id: descriptor.id,
    version: descriptor.version,
    machine,
  }
}

const toSnapshot = (snapshot: RuntimeValue): BridgeSnapshot => ({
  status: statusOf(snapshot),
  value: propertyOf(snapshot, 'value'),
  context: propertyOf(snapshot, 'context'),
  output: propertyOf(snapshot, 'output'),
  error: propertyOf(snapshot, 'error'),
})

type BridgeActorImpl = EffectActor<AnyActorLogic>

const inspectOf = (
  actor: BridgeActorImpl,
): (observer: (event: RuntimeValue) => void) => { readonly unsubscribe: () => void } => actor.inspect.bind(actor)

interface InspectionRecord {
  readonly type: RuntimeValue
  readonly event: RuntimeValue
  readonly actorRef: RuntimeValue
  readonly snapshot: RuntimeValue
}

const inspectionRecordOf = (inspection: RuntimeValue): InspectionRecord => {
  const value = recordOf(inspection)
  return {
    type: value['type'],
    event: value['event'],
    actorRef: value['actorRef'],
    snapshot: value['snapshot'],
  }
}

const addressOf = (actorRef: RuntimeValue): RuntimeValue => propertyOf(actorRef, 'address')

const receiptOfRecord = (record: InspectionRecord, actor: BridgeActorImpl): BridgeReceipt | undefined =>
  typeof actor.address === 'string' && addressOf(record.actorRef) === actor.address
    ? {
      event: record.event,
      snapshot: toSnapshot(record.snapshot),
      snapshotRef: record.snapshot,
    }
    : undefined

const transitionReceiptOf = (inspection: RuntimeValue, actor: BridgeActorImpl): BridgeReceipt | undefined => {
  const record = inspectionRecordOf(inspection)
  if (record.type !== '@xstate.transition') return undefined
  return receiptOfRecord(record, actor)
}

const transactionObserverOf = (
  actor: BridgeActorImpl,
  observer: (receipt: BridgeReceipt) => void,
): (inspection: RuntimeValue) => void =>
(inspection) => {
  const receipt = transitionReceiptOf(inspection, actor)
  if (receipt !== undefined) observer(receipt)
}

interface SettledState {
  called: boolean
}

const settleOnce = (
  state: SettledState,
  snapshot: BridgeSnapshot,
  observer: (snapshot: BridgeSnapshot) => void,
): void => {
  if (state.called) return
  state.called = true
  observer(snapshot)
}

const settleActive = (
  state: SettledState,
  value: RuntimeValue,
  observer: (snapshot: BridgeSnapshot) => void,
): void => {
  const next = toSnapshot(value)
  if (next.status === 'active') return
  settleOnce(state, next, observer)
}

const nativeOf = (actor: BridgeActorImpl): RuntimeValue => unchecked<RuntimeValue>(actor.getSnapshot())

const currentOf = (actor: BridgeActorImpl): BridgeSnapshot => toSnapshot(nativeOf(actor))

const settledSubscriberOf = (
  actor: BridgeActorImpl,
  observer: (snapshot: BridgeSnapshot) => void,
) => {
  const state: SettledState = { called: false }
  return {
    next: (value: RuntimeValue) => settleActive(state, value, observer),
    error: (error: UnknownInput) =>
      settleOnce(
        state,
        { ...currentOf(actor), status: 'error', error: unchecked<RuntimeValue>(error) },
        observer,
      ),
    complete: () => settleOnce(state, currentOf(actor), observer),
  }
}

const STATUSES: ReadonlySet<RuntimeValue> = new Set(['active', 'done', 'error', 'stopped'])

const isMachineIdentity = (value: RuntimeValue): boolean =>
  typeof propertyOf(value, 'id') === 'string' && typeof propertyOf(value, 'version') === 'string'

const isPersistedSnapshot = (value: UnknownInput): value is PersistedSnapshot => {
  const record = recordOf(unchecked<RuntimeValue>(value))
  return STATUSES.has(record['status']) && 'value' in record && 'context' in record &&
    isObject(record['children']) && Array.isArray(record['timers']) && isMachineIdentity(record['machine'])
}

const persistedOf = (value: UnknownInput): PersistedSnapshot => {
  if (!isPersistedSnapshot(value)) throw new Error('the native actor returned an unversioned snapshot')
  return value
}

const bridgeActorOf = (actor: BridgeActorImpl): BridgeActor => ({
  send: (event: RuntimeValue) => {
    actor.send(event)
  },
  stop: () => {
    actor.stop()
  },
  getSnapshot: () => currentOf(actor),
  getSnapshotRef: () => nativeOf(actor),
  getPersistedSnapshot: () => persistedOf(actor.getPersistedSnapshot()),
  onTransaction: (observer) => {
    const subscription = inspectOf(actor)(transactionObserverOf(actor, observer))
    return () => subscription.unsubscribe()
  },
  onSettled: (observer) => {
    const subscription = actor.subscribe(settledSubscriberOf(actor, observer))
    return () => subscription.unsubscribe()
  },
})

const codecFor = (bridge: BridgeMachine) => createSnapshotCodec(bridge.machine, Schema.declare(isPersistedSnapshot))

/** @internal */
export type RestorableSnapshot = Effect.Success<ReturnType<ReturnType<typeof codecFor>['decode']>>

/** @internal */
export const startBridgeActor = (options: {
  readonly bridge: BridgeMachine
  readonly snapshot?: RestorableSnapshot | undefined
}): Effect.Effect<BridgeActor, never, RuntimeValue> => {
  const program = options.snapshot === undefined
    ? createEffectActor(options.bridge.machine)
    : createEffectActor(options.bridge.machine, { snapshot: options.snapshot })
  return Effect.map(program, (actor) => bridgeActorOf(actor))
}

const withoutUndefined = (value: RuntimeValue): RuntimeValue =>
  isObject(value) && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(recordOf(value)).filter(([, field]) => field !== undefined))
    : value

const jsonChild = (child: RuntimeValue): RuntimeValue => {
  const record = recordOf(withoutUndefined(child))
  return 'snapshot' in record ? { ...record, snapshot: withoutUndefined(record['snapshot']) } : record
}

/** @internal */
export const encodeBridgeSnapshot = (options: {
  readonly bridge: BridgeMachine
  readonly persisted: PersistedSnapshot
  readonly payload: SnapshotPayload
}): Effect.Effect<string, RuntimeValue> => {
  const children = Object.fromEntries(
    Object.entries(options.payload.children).map(([id, child]) => [id, jsonChild(child)]),
  )
  return codecFor(options.bridge).encode(
    persistedOf(withoutUndefined({ ...options.persisted, context: options.payload.context, children })),
  )
}

const versionOf = (version: string): Effect.Effect<number, SnapshotCodecError> => {
  const parsed = Number(version)
  return String(parsed) === version && Number.isFinite(parsed)
    ? Effect.succeed(parsed)
    : Effect.fail(
      new SnapshotCodecError({
        stage: 'decode',
        path: '$.snapshot.machine.version',
        reason: 'Expected a canonical number',
      }),
    )
}

/** @internal */
export interface DecodedSnapshot {
  readonly snapshot: RestorableSnapshot
  readonly machineId: string
  readonly machineVersion: number
}

/** @internal */
export const decodeBridgeSnapshot = (options: {
  readonly bridge: BridgeMachine
  readonly json: string
}): Effect.Effect<DecodedSnapshot, RuntimeValue> =>
  Effect.flatMap(
    codecFor(options.bridge).decode(options.json),
    (snapshot) =>
      Effect.map(
        versionOf(snapshot.machine.version),
        (machineVersion) => ({ snapshot, machineId: snapshot.machine.id, machineVersion }),
      ),
  )

/** @internal */
export const taskCauseOf = (error: RuntimeValue): Cause.Cause<RuntimeValue> =>
  unchecked<Cause.Cause<RuntimeValue>>(causeFromError(error))
