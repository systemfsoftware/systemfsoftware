import { causeFromError, createEffectActor, createEffectLogic, createSnapshotCodec } from '@xstate/effect'
import { Cause, Effect, Option, Result, Schema } from 'effect'
import { setup, type Snapshot } from 'xstate'

export interface BridgeTransition {
  readonly target: string
  readonly context?: unknown
}

export type BridgeTransitionFn = (
  context: unknown,
  event: unknown,
) => BridgeTransition | undefined

export interface BridgeInvoke {
  readonly id: string
  readonly run: (context: unknown) => Effect.Effect<unknown, unknown, unknown>
  readonly onDone?: BridgeTransitionFn
  readonly onError?: BridgeTransitionFn
}

export interface BridgeTimer {
  readonly name: string
  readonly delay: (context: unknown) => number
  readonly transition: BridgeTransitionFn
}

export interface BridgeState {
  readonly final: boolean
  readonly finalOutput?: (context: unknown) => unknown
  readonly on?: Readonly<Record<string, BridgeTransitionFn>>
  readonly after?: readonly BridgeTimer[]
  readonly invoke?: readonly BridgeInvoke[]
}

export interface BridgeMachineDescriptor {
  readonly id: string
  readonly version: number
  readonly initial: string
  readonly context: unknown
  readonly states: Readonly<Record<string, BridgeState>>
}

export interface BridgeMachine {
  readonly __bridgeMachine: symbol
  readonly id: string
  readonly version: number
  readonly machine: unknown
}

export interface BridgeReceipt {
  readonly event: unknown
  readonly snapshot: BridgeSnapshot
  readonly snapshotRef: unknown
}

export interface BridgeSnapshot {
  readonly status: string
  readonly value: unknown
  readonly context: unknown
  readonly output: unknown
  readonly error: unknown
}

export interface BridgeActor {
  send(event: unknown): void
  stop(): void
  getSnapshot(): BridgeSnapshot
  getSnapshotRef(): unknown
  getPersistedSnapshot(): unknown
  onTransaction(observer: (receipt: BridgeReceipt) => void): () => void
  onSettled(observer: (snapshot: BridgeSnapshot) => void): () => void
  taskError(error: unknown): unknown
}

const bridgeMachineBrand: unique symbol = Symbol('effect-machine/BridgeMachine')

const invokeTransition = (
  transition: BridgeTransitionFn | undefined,
): unknown =>
  transition === undefined
    ? undefined
    : ({ context, event }: { readonly context: unknown; readonly event: unknown }) => transition(context, event)

export const createBridgeMachine = (descriptor: BridgeMachineDescriptor): BridgeMachine => {
  const actors: Record<string, unknown> = {}
  const delays: Record<string, (args: { readonly context: unknown }) => number> = {}
  const states: Record<string, unknown> = {}
  let actorIndex = 0
  for (const [stateName, state] of Object.entries(descriptor.states)) {
    if (state.final) {
      states[stateName] = {
        type: 'final',
        output: state.finalOutput === undefined
          ? undefined
          : ({ context }: { readonly context: unknown }) => state.finalOutput?.(context),
      }
      continue
    }
    const on: Record<string, unknown> = {}
    if (state.on !== undefined) {
      for (const [eventKey, transition] of Object.entries(state.on)) {
        on[eventKey] = invokeTransition(transition)
      }
    }
    const after: Record<string, unknown> = {}
    if (state.after !== undefined) {
      for (const timer of state.after) {
        delays[timer.name] = ({ context }) => timer.delay(context)
        after[timer.name] = invokeTransition(timer.transition)
      }
    }
    const invoke: unknown[] = []
    if (state.invoke !== undefined) {
      for (const inv of state.invoke) {
        const actorKey = `invoke${actorIndex++}`
        const logic = createEffectLogic({
          effect: ({ input }: { readonly input: unknown }) => inv.run(input) as Effect.Effect<unknown, unknown, never>,
        })
        actors[actorKey] = logic
        const config: Record<string, unknown> = {
          id: inv.id,
          src: actorKey,
          input: ({ context }: { readonly context: unknown }) => context,
        }
        if (inv.onDone !== undefined) {
          config['onDone'] = invokeTransition(inv.onDone)
        }
        if (inv.onError !== undefined) {
          config['onError'] = invokeTransition(inv.onError)
        }
        invoke.push(config)
      }
    }
    const stateConfig: Record<string, unknown> = {}
    if (Object.keys(on).length > 0) stateConfig['on'] = on
    if (Object.keys(after).length > 0) stateConfig['after'] = after
    if (invoke.length > 0) stateConfig['invoke'] = invoke
    states[stateName] = stateConfig
  }
  const machine = setup({
    actors: actors as never,
    delays: delays as never,
  }).createMachine({
    id: descriptor.id,
    version: String(descriptor.version),
    initial: descriptor.initial,
    context: descriptor.context,
    states,
  })
  const created = machine
  return {
    __bridgeMachine: bridgeMachineBrand,
    id: descriptor.id,
    version: descriptor.version,
    machine: created,
  }
}

const toSnapshot = (snapshot: unknown): BridgeSnapshot => {
  const value = snapshot as {
    readonly status?: string
    readonly value?: unknown
    readonly context?: unknown
    readonly output?: unknown
    readonly error?: unknown
  }
  return {
    status: typeof value.status === 'string' ? value.status : 'active',
    value: value.value,
    context: value.context,
    output: value.output,
    error: value.error,
  }
}

interface BridgeActorImpl {
  readonly address: string
  send(event: unknown): void
  stop(): void
  getSnapshot(): unknown
  getSnapshotRef(): unknown
  getPersistedSnapshot(): unknown
  inspect?: (observer: (event: unknown) => void) => { readonly unsubscribe: () => void }
  system: {
    readonly inspect: (observer: (event: unknown) => void) => { readonly unsubscribe: () => void }
  }
  subscribe(observer: {
    readonly next: (value: unknown) => void
    readonly error: () => void
    readonly complete: () => void
  }): { readonly unsubscribe: () => void }
}

export const startBridgeActor = (
  bridge: BridgeMachine,
  options?: { readonly snapshot?: unknown },
): Effect.Effect<BridgeActor, never, never> => {
  const logic = bridge.machine
  const program = (options?.snapshot === undefined
    ? createEffectActor(logic)
    : createEffectActor(logic, { snapshot: options.snapshot as Snapshot<unknown> })) as unknown as Effect.Effect<
      BridgeActorImpl,
      never,
      never
    >
  return Effect.flatMap(program, (actor) =>
    Effect.gen(function*() {
      const snapshot = () => toSnapshot(actor.getSnapshot())
      const taskError = (error: unknown): unknown => unwrapTaskError(error)
      return {
        send: (event: unknown) => {
          actor.send(event)
        },
        stop: () => {
          actor.stop()
        },
        getSnapshot: snapshot,
        getSnapshotRef: () => actor.getSnapshot(),
        getPersistedSnapshot: () => actor.getPersistedSnapshot(),
        onTransaction: (observer: (receipt: BridgeReceipt) => void) => {
          const inspect = actor.inspect !== undefined
            ? actor.inspect.bind(actor)
            : actor.system.inspect.bind(actor.system)
          const subscription = inspect((inspection) => {
            const record = inspection as {
              readonly type?: string
              readonly event?: unknown
              readonly actorRef?: { readonly address?: string }
              readonly snapshot?: unknown
            }
            if (record.type !== '@xstate.transition') return
            if (record.actorRef?.address !== actor.address) return
            observer({
              event: record.event,
              snapshot: toSnapshot(record.snapshot),
              snapshotRef: record.snapshot,
            })
          })
          return () => subscription.unsubscribe()
        },
        onSettled: (observer: (snapshot: BridgeSnapshot) => void) => {
          let called = false
          const subscription = actor.subscribe({
            next: (value: unknown) => {
              const next = toSnapshot(value)
              if (next.status === 'active' || called) return
              called = true
              observer(next)
            },
            error: () => {
              if (called) return
              called = true
              observer(snapshot())
            },
            complete: () => {
              if (called) return
              called = true
              observer(snapshot())
            },
          })
          return () => subscription.unsubscribe()
        },
        taskError,
      }
    }))
}

const codecFor = (bridge: BridgeMachine) =>
  createSnapshotCodec(
    bridge.machine,
    Schema.Unknown,
  ) as unknown as {
    readonly encode: (snapshot: unknown) => Effect.Effect<string, unknown, never>
    readonly decode: (json: string) => Effect.Effect<unknown, unknown, never>
  }

export const encodeBridgeSnapshot = (
  bridge: BridgeMachine,
  persisted: unknown,
): Effect.Effect<string, unknown, never> => codecFor(bridge).encode(persisted)

export const decodeBridgeSnapshot = (
  bridge: BridgeMachine,
  json: string,
): Effect.Effect<
  { readonly snapshot: unknown; readonly machineId: string; readonly machineVersion: number },
  unknown,
  never
> =>
  Effect.map(codecFor(bridge).decode(json), (snapshot) => {
    const embedded = snapshot as { readonly machine?: { readonly id?: unknown; readonly version?: unknown } }
    const rawVersion = embedded.machine?.version
    const parsedVersion = typeof rawVersion === 'number' ? rawVersion : Number(rawVersion)
    return {
      snapshot,
      machineId: typeof embedded.machine?.id === 'string' ? embedded.machine.id : bridge.id,
      machineVersion: Number.isFinite(parsedVersion) ? parsedVersion : Number.NaN,
    }
  })

export const runBridge = <A, E, R>(
  bridge: BridgeMachine,
  options: { readonly snapshot?: unknown } | undefined,
  run: (actor: BridgeActor) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> => Effect.flatMap(startBridgeActor(bridge, options), run)

export const unwrapTaskError = (error: unknown): unknown => {
  const cause = causeFromError(error)
  const failure = Cause.findErrorOption(cause)
  return Option.isSome(failure) ? failure.value : Cause.squash(cause)
}

export const unwrapBridgeResult = (result: unknown): unknown => {
  if (Result.isSuccess(result as Result.Result<unknown, unknown>)) {
    return { ok: true, value: (result as Result.Success<unknown, unknown>).success }
  }
  if (Result.isFailure(result as Result.Result<unknown, unknown>)) {
    return { ok: false, error: (result as Result.Failure<unknown, unknown>).failure }
  }
  return result
}
