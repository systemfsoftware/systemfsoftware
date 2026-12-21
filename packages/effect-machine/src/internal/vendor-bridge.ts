import { causeFromError, createEffectActor, createEffectLogic, createSnapshotCodec } from '@xstate/effect'
import { Cause, Effect, Option, Schema } from 'effect'
import { setup } from 'xstate'
import type { RuntimeValue } from '../RuntimeValue.js'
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
  readonly context: RuntimeValue
  readonly states: Readonly<Record<string, BridgeState>>
}

/** @internal */
export interface BridgeMachine {
  readonly __bridgeMachine: symbol
  readonly id: string
  readonly version: number
  readonly machine: RuntimeValue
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
export interface BridgeActor {
  send(event: RuntimeValue): void
  stop(): void
  getSnapshot(): BridgeSnapshot
  getSnapshotRef(): RuntimeValue
  getPersistedSnapshot(): RuntimeValue
  onTransaction(observer: (receipt: BridgeReceipt) => void): () => void
  onSettled(observer: (snapshot: BridgeSnapshot) => void): () => void
  taskError(error: RuntimeValue): RuntimeValue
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
  readonly actors: Record<string, RuntimeValue>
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
  const logic = createEffectLogic(unchecked<Parameters<typeof createEffectLogic>[0]>({
    effect: ({ input }: { readonly input: RuntimeValue }) => inv.run(input),
  }))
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

interface BridgeActorImpl {
  readonly address: string
  send(event: RuntimeValue): void
  stop(): void
  getSnapshot(): RuntimeValue
  getSnapshotRef(): RuntimeValue
  getPersistedSnapshot(): RuntimeValue
  inspect?: (observer: (event: RuntimeValue) => void) => { readonly unsubscribe: () => void }
  system: {
    readonly inspect: (observer: (event: RuntimeValue) => void) => { readonly unsubscribe: () => void }
  }
  subscribe(observer: {
    readonly next: (value: RuntimeValue) => void
    readonly error: () => void
    readonly complete: () => void
  }): { readonly unsubscribe: () => void }
}

const inspectOf = (
  actor: BridgeActorImpl,
): (observer: (event: RuntimeValue) => void) => { readonly unsubscribe: () => void } =>
  actor.inspect === undefined ? actor.system.inspect.bind(actor.system) : actor.inspect.bind(actor)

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
  addressOf(record.actorRef) === actor.address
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

const settledSubscriberOf = (
  actor: BridgeActorImpl,
  observer: (snapshot: BridgeSnapshot) => void,
) => {
  const state: SettledState = { called: false }
  return {
    next: (value: RuntimeValue) => settleActive(state, value, observer),
    error: () => settleOnce(state, toSnapshot(actor.getSnapshot()), observer),
    complete: () => settleOnce(state, toSnapshot(actor.getSnapshot()), observer),
  }
}

const bridgeActorOf = (actor: BridgeActorImpl): BridgeActor => ({
  send: (event: RuntimeValue) => {
    actor.send(event)
  },
  stop: () => {
    actor.stop()
  },
  getSnapshot: () => toSnapshot(actor.getSnapshot()),
  getSnapshotRef: () => actor.getSnapshot(),
  getPersistedSnapshot: () => actor.getPersistedSnapshot(),
  onTransaction: (observer) => {
    const subscription = inspectOf(actor)(transactionObserverOf(actor, observer))
    return () => subscription.unsubscribe()
  },
  onSettled: (observer) => {
    const subscription = actor.subscribe(settledSubscriberOf(actor, observer))
    return () => subscription.unsubscribe()
  },
  taskError: (error: RuntimeValue): RuntimeValue => unwrapTaskError(error),
})

type NativeActorLogic = Parameters<typeof createEffectActor>[0]
type NativeActorSnapshot = NonNullable<Parameters<typeof createEffectActor>[1]>['snapshot']
type NativeSnapshotMachine = Parameters<typeof createSnapshotCodec>[0]

/** @internal */
export const startBridgeActor = (options: {
  readonly bridge: BridgeMachine
  readonly snapshot?: RuntimeValue | undefined
}): Effect.Effect<BridgeActor, never, never> => {
  const logic = unchecked<NativeActorLogic>(options.bridge.machine)
  const program = options.snapshot === undefined
    ? createEffectActor(logic)
    : createEffectActor(logic, {
      snapshot: unchecked<NativeActorSnapshot>(options.snapshot),
    })
  return Effect.map(
    unchecked<Effect.Effect<BridgeActorImpl, never, never>>(program),
    (actor) => bridgeActorOf(actor),
  )
}

interface SnapshotCodec {
  readonly encode: (snapshot: RuntimeValue) => Effect.Effect<string, RuntimeValue, never>
  readonly decode: (json: string) => Effect.Effect<RuntimeValue, RuntimeValue, never>
}

const codecFor = (bridge: BridgeMachine): SnapshotCodec =>
  unchecked<SnapshotCodec>(createSnapshotCodec(unchecked<NativeSnapshotMachine>(bridge.machine), Schema.Unknown))

const normalizeSnapshot = (snapshot: RuntimeValue): RuntimeValue => {
  if (!isObject(snapshot)) return snapshot
  const normalized: Record<string, RuntimeValue> = Object.fromEntries(
    Object.entries(recordOf(snapshot)).filter(([, value]) => value !== undefined),
  )
  const children = normalized['children']
  if (isObject(children)) {
    normalized['children'] = Object.fromEntries(
      Object.entries(recordOf(children)).map(([id, child]): readonly [string, RuntimeValue] => {
        if (!isObject(child)) return [id, child]
        const childRecord = recordOf(child)
        const childSnapshot = childRecord['snapshot']
        return [id, { ...childRecord, snapshot: normalizeSnapshot(childSnapshot) }]
      }),
    )
  }
  return normalized
}

/** @internal */
export const encodeBridgeSnapshot = (options: {
  readonly bridge: BridgeMachine
  readonly persisted: RuntimeValue
}): Effect.Effect<string, RuntimeValue, never> => codecFor(options.bridge).encode(normalizeSnapshot(options.persisted))

const embeddedMachineOf = (snapshot: RuntimeValue): Record<string, RuntimeValue> =>
  recordOf(propertyOf(snapshot, 'machine'))

const machineIdOf = (machine: Record<string, RuntimeValue>, fallback: string): string => {
  const id = machine['id']
  return typeof id === 'string' ? id : fallback
}

const parsedNumber = (value: RuntimeValue): number => typeof value === 'number' ? value : Number(value)

const finiteOrNaN = (value: RuntimeValue): number => {
  const parsed = parsedNumber(value)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

/** @internal */
export const decodeBridgeSnapshot = (options: {
  readonly bridge: BridgeMachine
  readonly json: string
}): Effect.Effect<
  { readonly snapshot: RuntimeValue; readonly machineId: string; readonly machineVersion: number },
  RuntimeValue,
  never
> =>
  Effect.map(codecFor(options.bridge).decode(options.json), (snapshot) => {
    const machine = embeddedMachineOf(snapshot)
    return {
      snapshot,
      machineId: machineIdOf(machine, options.bridge.id),
      machineVersion: finiteOrNaN(machine['version']),
    }
  })

/** @internal */
export const unwrapTaskError = (error: RuntimeValue): RuntimeValue => {
  const cause = causeFromError(unchecked<Parameters<typeof causeFromError>[0]>(error))
  const failure = Cause.findErrorOption(cause)
  return Option.isSome(failure) ? failure.value : unchecked<RuntimeValue>(Cause.squash(cause))
}
