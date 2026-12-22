import { type Cause, Clock, Context, Effect, Result, Schema } from 'effect'
import type { Layer, Scope } from 'effect'
import { dual } from 'effect/Function'
import { isSchemaError, SchemaError } from 'effect/Schema'
import * as SchemaIssue from 'effect/SchemaIssue'
import type { ControlledActor } from './ControlledActor.js'
import { type ActorStopped, type Applied, type EventDecodeRejected, type TransitionRejected } from './errors.js'
import { definitionOfSealed, type RuntimeDefinition } from './internal/definition.js'
import { buildEngineBridge, type EngineOutcome, type EngineRuntime, stateNameOf } from './internal/engine.js'
import { unchecked } from './internal/unchecked.js'
import {
  type BridgeActor,
  type BridgeReceipt,
  type BridgeSnapshot,
  decodeBridgeSnapshot,
  type DecodedSnapshot,
  encodeBridgeSnapshot,
  type RestorableSnapshot,
  type SnapshotPayload,
  startBridgeActor,
} from './internal/vendor-bridge.js'
import type { SealedMachine, StateSchemas } from './Machine.js'
import type { RuntimeValue, UnknownInput } from './RuntimeValue.js'
import type { SnapshotWire } from './Snapshot.js'
import { SnapshotDecodeError, SnapshotVersionMismatchError } from './Snapshot.js'

const EnvelopeSchema = Schema.Struct({
  machineId: Schema.String,
  version: Schema.Finite,
  snapshot: Schema.String,
})

const failureSchemaError = (input: UnknownInput): SchemaError =>
  new SchemaError(new SchemaIssue.InvalidType(Schema.Never.ast, input, { reportInput: true }))

const asSchemaError = (error: RuntimeValue): SchemaError => {
  if (isSchemaError(error)) return error
  return failureSchemaError(error)
}

const isObject = (value: UnknownInput): value is Record<string, RuntimeValue> =>
  typeof value === 'object' && value !== null

const rawEventType = (raw: UnknownInput): RuntimeValue => isObject(raw) ? raw['type'] : undefined

const eventTypeOf = (raw: UnknownInput): string | undefined => {
  const type = rawEventType(raw)
  return typeof type === 'string' ? type : undefined
}

const eventBodyOf = (value: RuntimeValue, type: string): object => isObject(value) ? { ...value, type } : { type }

const decodeEventValue = (
  schema: Schema.Top,
  raw: UnknownInput,
  type: string,
): Result.Result<object, SchemaError> => {
  const decoded = Schema.decodeResult(
    unchecked<Schema.Codec<RuntimeValue, UnknownInput, never, never>>(schema),
  )(raw)
  if (Result.isFailure(decoded)) return Result.fail(decoded.failure)
  return Result.succeed(eventBodyOf(unchecked<RuntimeValue>(decoded.success), type))
}

const decodeEventType = (
  definition: RuntimeDefinition,
  raw: UnknownInput,
  type: string,
): Result.Result<object, SchemaError> => {
  const schema = definition.events[type]
  if (schema === undefined) return Result.fail(failureSchemaError(raw))
  return decodeEventValue(schema, raw, type)
}

const decodeEvent = (
  definition: RuntimeDefinition,
  rawEvent: UnknownInput,
): Result.Result<object, SchemaError> => {
  const type = eventTypeOf(rawEvent)
  if (type === undefined) return Result.fail(failureSchemaError(rawEvent))
  return decodeEventType(definition, rawEvent, type)
}

const interpretFinalFailure = (
  result: Result.Result<RuntimeValue, RuntimeValue>,
): Effect.Effect<RuntimeValue, RuntimeValue, never> => {
  if (Result.isFailure(result)) return Effect.fail(result.failure)
  return Effect.die(new Error('Final state did not produce a Result'))
}

const interpretFinalOutput = (output: RuntimeValue): Effect.Effect<RuntimeValue, RuntimeValue, never> => {
  const result = unchecked<Result.Result<RuntimeValue, RuntimeValue>>(output)
  if (Result.isSuccess(result)) return Effect.succeed(result.success)
  return interpretFinalFailure(result)
}

const interpretFinalDone = (snapshot: BridgeSnapshot): Effect.Effect<RuntimeValue, RuntimeValue, never> => {
  if (snapshot.status !== 'done') {
    return Effect.die(new Error(`Controlled actor stopped before reaching a final state (${snapshot.status})`))
  }
  return interpretFinalOutput(snapshot.output)
}

const interpretFinal = (
  snapshot: BridgeSnapshot,
  haltedCause: Cause.Cause<RuntimeValue> | undefined,
): Effect.Effect<RuntimeValue, RuntimeValue, never> => {
  if (haltedCause !== undefined) return Effect.failCause(haltedCause)
  if (snapshot.status === 'error') return Effect.die(snapshot.error)
  return interpretFinalDone(snapshot)
}

type PayloadCodec = Schema.Codec<RuntimeValue, RuntimeValue, never, never>

const contextCodecOf = (definition: RuntimeDefinition, stateName: string): PayloadCodec | undefined => {
  const schema = definition.states[stateName]
  return schema === undefined
    ? undefined
    : unchecked<PayloadCodec>(Schema.toCodecJson(unchecked<PayloadCodec>(schema)))
}

const withInput = (child: RuntimeValue, input: RuntimeValue): RuntimeValue =>
  isObject(child) ? { ...child, snapshot: { ...unchecked<object>(child['snapshot']), input } } : child

const inputOf = (child: RuntimeValue): RuntimeValue => {
  const snapshot = isObject(child) ? child['snapshot'] : undefined
  return isObject(snapshot) ? snapshot['input'] : undefined
}

const payloadThrough = (
  convert: (context: RuntimeValue) => Result.Result<RuntimeValue, SchemaError>,
  payload: SnapshotPayload,
): Result.Result<SnapshotPayload, SchemaError> =>
  Result.gen(function*() {
    const context = yield* convert(payload.context)
    const children: Record<string, RuntimeValue> = {}
    for (const [id, child] of Object.entries(payload.children)) {
      const input = inputOf(child)
      children[id] = input === undefined ? child : withInput(child, yield* convert(input))
    }
    return { context, children }
  })

interface PendingSend {
  readonly event: object
  readonly resume: (
    effect: Effect.Effect<
      Applied<string, RuntimeValue>,
      TransitionRejected<RuntimeValue> | ActorStopped | EventDecodeRejected | RuntimeValue
    >,
  ) => void
}

type Actor = ControlledActor<StateSchemas, StateSchemas, RuntimeValue, RuntimeValue, RuntimeValue>

type SendEffect = Effect.Effect<
  Applied<string, RuntimeValue>,
  TransitionRejected<RuntimeValue> | ActorStopped | EventDecodeRejected | RuntimeValue
>

const outcomeKindOf = (outcome: EngineOutcome | undefined): string | undefined => {
  if (outcome === undefined) return undefined
  return outcome.kind
}

const decisionErrorOf = (outcome: EngineOutcome | undefined): RuntimeValue | undefined => {
  if (outcomeKindOf(outcome) !== 'decisionError') return undefined
  return unchecked<EngineOutcome & { readonly error: RuntimeValue }>(outcome).error
}

const makeControlledActor = (
  definition: RuntimeDefinition,
  engine: EngineRuntime,
  bridgeActor: BridgeActor,
): {
  readonly actor: Actor
  readonly dispose: () => void
} => {
  const pendingSends = new Map<object, PendingSend>()
  const finalWaiters = new Set<(snapshot: BridgeSnapshot | undefined) => void>()
  let logicalStopped = false
  let disposed = false
  let settled: BridgeSnapshot | undefined
  let lastSnapshotRef: RuntimeValue = bridgeActor.getSnapshotRef()

  const isStopped = (): boolean => logicalStopped || engine.isHalted()

  const pendingMapEntry = (event: RuntimeValue): PendingSend | undefined =>
    isObject(event) ? pendingSends.get(event) : undefined

  const removePending = (event: RuntimeValue, pending: PendingSend): PendingSend => {
    if (isObject(event)) pendingSends.delete(event)
    return pending
  }

  const takePending = (event: RuntimeValue): PendingSend | undefined => {
    const pending = pendingMapEntry(event)
    if (pending === undefined) return undefined
    return removePending(event, pending)
  }

  const resumeDecisionError = (pending: PendingSend, outcome: EngineOutcome | undefined): boolean => {
    const error = decisionErrorOf(outcome)
    if (error === undefined) return false
    pending.resume(Effect.fail(error))
    return true
  }

  const resumeRejected = (pending: PendingSend, receipt: BridgeReceipt): boolean => {
    if (receipt.snapshotRef !== lastSnapshotRef) return false
    pending.resume(Effect.fail({
      _tag: 'TransitionRejected',
      currentState: stateNameOf(receipt.snapshot.value),
      event: pending.event,
    }))
    return true
  }

  const resumeApplied = (pending: PendingSend, receipt: BridgeReceipt): void => {
    pending.resume(Effect.succeed({
      _tag: 'Applied',
      state: stateNameOf(receipt.snapshot.value),
      context: receipt.snapshot.context,
    }))
  }

  const resumeFirstFailure = (receipt: BridgeReceipt, pending: PendingSend): boolean => {
    if (resumeDecisionError(pending, engine.outcomes.get(pending.event))) return true
    return resumeRejected(pending, receipt)
  }

  const resolveReceiptPending = (receipt: BridgeReceipt, pending: PendingSend): void => {
    if (resumeFirstFailure(receipt, pending)) return
    resumeApplied(pending, receipt)
  }

  const resolvePending = (receipt: BridgeReceipt): void => {
    const pending = takePending(receipt.event)
    if (pending === undefined) return
    resolveReceiptPending(receipt, pending)
  }

  const resumeStoppedPending = (eventKey: object, pending: PendingSend): void => {
    const error = decisionErrorOf(engine.outcomes.get(eventKey))
    if (error !== undefined) {
      pending.resume(Effect.fail(error))
      return
    }
    pending.resume(Effect.fail({ _tag: 'ActorStopped' }))
  }

  const drainPendingSends = (): void => {
    for (const [eventKey, pending] of pendingSends) {
      pendingSends.delete(eventKey)
      resumeStoppedPending(eventKey, pending)
    }
  }

  const notifyWaiters = (snapshot: BridgeSnapshot | undefined): void => {
    for (const waiter of Array.from(finalWaiters)) {
      finalWaiters.delete(waiter)
      waiter(snapshot)
    }
  }

  const settle = (snapshot: BridgeSnapshot): void => {
    logicalStopped = true
    settled = snapshot
    drainPendingSends()
    notifyWaiters(snapshot)
  }

  const unsubscribeTransaction = bridgeActor.onTransaction((receipt) => {
    resolvePending(receipt)
    lastSnapshotRef = receipt.snapshotRef
  })
  const unsubscribeSettled = bridgeActor.onSettled(settle)

  const stoppedEffect = (): Effect.Effect<Applied<string, RuntimeValue>, ActorStopped> =>
    Effect.fail<ActorStopped>({ _tag: 'ActorStopped' })

  const dispatchSend = (
    event: object,
  ): Effect.Effect<
    Applied<string, RuntimeValue>,
    TransitionRejected<RuntimeValue> | ActorStopped | EventDecodeRejected | RuntimeValue
  > =>
    Effect.callback((resume) => {
      if (isStopped()) {
        resume(stoppedEffect())
        return
      }
      const pending: PendingSend = { event, resume }
      pendingSends.set(event, pending)
      bridgeActor.send(event)
      return Effect.sync(() => {
        pendingSends.delete(event)
      })
    })

  const dispatchDecoded = (event: object): SendEffect => {
    if (isStopped()) return stoppedEffect()
    return dispatchSend(event)
  }

  const decodeAndDispatch = (rawEvent: UnknownInput): SendEffect => {
    const decoded = decodeEvent(definition, rawEvent)
    if (Result.isFailure(decoded)) {
      return Effect.fail<EventDecodeRejected>({
        _tag: 'EventDecodeRejected',
        rawEvent,
        issue: decoded.failure,
      })
    }
    return dispatchDecoded(decoded.success)
  }

  const send = (rawEvent: UnknownInput): SendEffect =>
    Effect.suspend(() => {
      if (isStopped()) return stoppedEffect()
      return decodeAndDispatch(rawEvent)
    })

  const waitFinal = (
    resume: (effect: Effect.Effect<RuntimeValue, RuntimeValue>) => void,
  ): Effect.Effect<void> => {
    const waiter = (snapshot: BridgeSnapshot | undefined) => {
      if (snapshot === undefined) {
        resume(Effect.interrupt)
        return
      }
      resume(interpretFinal(snapshot, engine.haltedCause.value))
    }
    finalWaiters.add(waiter)
    return Effect.sync(() => {
      finalWaiters.delete(waiter)
    })
  }

  const awaitFinal: Effect.Effect<RuntimeValue, RuntimeValue> = Effect.callback((resume) => {
    if (settled !== undefined) {
      resume(interpretFinal(settled, engine.haltedCause.value))
      return
    }
    if (disposed) {
      resume(Effect.interrupt)
      return
    }
    return waitFinal(resume)
  })

  const snapshot: Effect.Effect<SnapshotWire, SchemaError, never> = Effect.gen(function*() {
    const persisted = bridgeActor.getPersistedSnapshot()
    const codec = contextCodecOf(definition, stateNameOf(persisted.value))
    const payload = codec === undefined
      ? persisted
      : yield* Effect.fromResult(payloadThrough(Schema.encodeResult(codec), persisted))
    const encoded = yield* Effect.mapError(
      encodeBridgeSnapshot({ bridge: engine.bridge, persisted, payload }),
      asSchemaError,
    )
    return { machineId: definition.id, version: definition.version, snapshot: encoded }
  })

  const actor: Actor = { send, snapshot, awaitFinal }

  return {
    actor,
    dispose: () => {
      if (disposed) return
      disposed = true
      logicalStopped = true
      unsubscribeTransaction()
      unsubscribeSettled()
      bridgeActor.stop()
      drainPendingSends()
      notifyWaiters(undefined)
    },
  }
}

interface InternalStart {
  readonly actor: Actor
  readonly dispose: () => void
}

type MillisClock = {
  readonly currentTimeMillisUnsafe: () => number
}

const clockOf = (context: Context.Context<never>): MillisClock => {
  const clock = Context.get(context, Clock.Clock)
  return unchecked<MillisClock>(clock)
}

const startRuntime = (
  definition: RuntimeDefinition,
  initialContext: RuntimeValue,
  snapshot: RestorableSnapshot | undefined,
): Effect.Effect<InternalStart, never, RuntimeValue> =>
  Effect.gen(function*() {
    const context = yield* Effect.context<never>()
    const clock = clockOf(context)
    const engine = buildEngineBridge({
      definition,
      clockNow: () => clock.currentTimeMillisUnsafe(),
      initialContext,
    })
    const bridgeActor = yield* startBridgeActor({ bridge: engine.bridge, snapshot })
    const controlled = makeControlledActor(definition, engine, bridgeActor)
    yield* Effect.addFinalizer(() => Effect.sync(controlled.dispose))
    return { actor: controlled.actor, dispose: controlled.dispose }
  })

const definitionOrDie = (machine: RuntimeValue): RuntimeDefinition => {
  const object = (() => {
    if (isObject(machine)) return machine
    throw new Error('expected a SealedMachine from Machine.finalize')
  })()
  const definition = definitionOfSealed.get(object)
  if (definition === undefined) {
    throw new Error('expected a SealedMachine from Machine.finalize')
  }
  return definition
}

const spawnImpl = <
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  R,
  Out,
  Err,
  OnDecisionErr,
>(
  machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  input: Schema.Schema.Type<Input>,
): Effect.Effect<
  ControlledActor<States, Events, Out, Err, OnDecisionErr>,
  Schema.SchemaError,
  R | Scope.Scope
> => {
  const definition = definitionOrDie(machine)
  const inputSchema = unchecked<Schema.Codec<RuntimeValue, RuntimeValue, never, never>>(definition.input)
  const program = Effect.gen(function*() {
    const decoded = yield* Schema.decodeEffect(inputSchema)(unchecked<RuntimeValue>(input))
    const initialContext = definition.context(decoded)
    const started = yield* startRuntime(definition, initialContext, undefined)
    return unchecked<ControlledActor<States, Events, Out, Err, OnDecisionErr>>(started.actor)
  })
  return unchecked<
    Effect.Effect<ControlledActor<States, Events, Out, Err, OnDecisionErr>, Schema.SchemaError, R | Scope.Scope>
  >(program)
}

export const spawn: {
  <
    Id extends string,
    Version extends number,
    Input extends Schema.Top,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
    input: Schema.Schema.Type<Input>,
  ): Effect.Effect<ControlledActor<States, Events, Out, Err, OnDecisionErr>, Schema.SchemaError, R | Scope.Scope>
  <Input extends Schema.Top>(
    input: Schema.Schema.Type<Input>,
  ): <
    Id extends string,
    Version extends number,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  ) => Effect.Effect<ControlledActor<States, Events, Out, Err, OnDecisionErr>, Schema.SchemaError, R | Scope.Scope>
} = dual(2, spawnImpl)

type Envelope = Schema.Schema.Type<typeof EnvelopeSchema>

const sameEnvelope = (definition: RuntimeDefinition, outer: Envelope): boolean =>
  [outer.machineId === definition.id, outer.version === definition.version].every((match) => match)

const versionErrorOf = (
  definition: RuntimeDefinition,
  outer: Envelope,
): SnapshotVersionMismatchError | undefined => {
  if (sameEnvelope(definition, outer)) return undefined
  return SnapshotVersionMismatchError.make({
    expectedMachineId: definition.id,
    actualMachineId: outer.machineId,
    expectedVersion: definition.version,
    actualVersion: outer.version,
  })
}

const checkedVersionEnvelopeOf = (
  definition: RuntimeDefinition,
  outer: Envelope,
): Effect.Effect<Envelope, SnapshotDecodeError | SnapshotVersionMismatchError> => {
  const versionFailure = versionErrorOf(definition, outer)
  if (versionFailure !== undefined) return Effect.fail(versionFailure)
  return Effect.succeed(outer)
}

const checkedEnvelopeOf = (
  definition: RuntimeDefinition,
  rawSnapshot: UnknownInput,
): Effect.Effect<Envelope, SnapshotDecodeError | SnapshotVersionMismatchError> => {
  const envelope = Schema.decodeUnknownResult(EnvelopeSchema)(rawSnapshot)
  if (Result.isFailure(envelope)) {
    return Effect.fail(SnapshotDecodeError.make({ machineId: definition.id, issue: envelope.failure }))
  }
  return checkedVersionEnvelopeOf(definition, envelope.success)
}

const decodedSnapshotError = (outer: Envelope, error: RuntimeValue): SnapshotDecodeError =>
  SnapshotDecodeError.make({
    machineId: outer.machineId,
    issue: asSchemaError(error),
  })

const snapshotIdentityMatches = (
  definition: RuntimeDefinition,
  outer: Envelope,
  decoded: { readonly machineId: string; readonly machineVersion: number },
): boolean =>
  [
    decoded.machineId === definition.id,
    decoded.machineId === outer.machineId,
    decoded.machineVersion === definition.version,
    decoded.machineVersion === outer.version,
  ].every((match) => match)

const snapshotVersionError = (
  definition: RuntimeDefinition,
  outer: Envelope,
  decoded: { readonly machineId: string; readonly machineVersion: number },
): SnapshotVersionMismatchError | undefined => {
  if (snapshotIdentityMatches(definition, outer, decoded)) return undefined
  return SnapshotVersionMismatchError.make({
    expectedMachineId: definition.id,
    actualMachineId: decoded.machineId,
    expectedVersion: definition.version,
    actualVersion: decoded.machineVersion,
  })
}

const expectedInvocationIds = (definition: RuntimeDefinition, stateName: string): ReadonlySet<string> => {
  const ids = new Set<string>()
  let taskIndex = 0
  for (const entry of definition.entriesByState[stateName] ?? []) {
    if (entry.kind !== 'read' && entry.kind !== 'mutate' && entry.kind !== 'notify') continue
    ids.add(`${stateName}:${entry.kind}:${taskIndex}`)
    taskIndex++
  }
  return ids
}

const expectedTimerIds = (definition: RuntimeDefinition, stateName: string): ReadonlySet<string> => {
  const ids = new Set<string>()
  for (const entry of definition.entriesByState[stateName] ?? []) {
    if (entry.kind !== 'after') continue
    ids.add(`${stateName}:after:${entry.name}`)
  }
  return ids
}

const timerIdOf = (timer: RuntimeValue): string | undefined => {
  if (!isObject(timer)) return undefined
  if (typeof timer['id'] === 'string') return timer['id']
  const event = timer['event']
  return isObject(event) && typeof event['delay'] === 'string' ? event['delay'] : undefined
}

const restorePreconditions = (
  definition: RuntimeDefinition,
  outer: Envelope,
  { snapshot }: DecodedSnapshot,
): Result.Result<RestorableSnapshot, SnapshotDecodeError> => {
  const stateName = stateNameOf(snapshot.value)
  const codec = contextCodecOf(definition, stateName)
  if (codec === undefined) return Result.fail(decodedSnapshotError(outer, snapshot.value))
  const invocationIds = expectedInvocationIds(definition, stateName)
  if (Object.keys(snapshot.children).some((id) => !invocationIds.has(id))) {
    return Result.fail(decodedSnapshotError(outer, snapshot.children))
  }
  const timerIds = expectedTimerIds(definition, stateName)
  if (snapshot.timers.some((timer) => !timerIds.has(timerIdOf(timer) ?? ''))) {
    return Result.fail(decodedSnapshotError(outer, snapshot.timers))
  }
  return Result.match(payloadThrough(Schema.decodeResult(codec), snapshot), {
    onFailure: (error) => Result.fail(decodedSnapshotError(outer, error)),
    onSuccess: (payload) => Result.succeed({ ...snapshot, ...payload }),
  })
}

const restoreWithEnvelope = (
  definition: RuntimeDefinition,
  outer: Envelope,
): Effect.Effect<Actor, SnapshotDecodeError | SnapshotVersionMismatchError, RuntimeValue> =>
  Effect.gen(function*() {
    const context = yield* Effect.context<never>()
    const clock = clockOf(context)
    const engine = buildEngineBridge({
      definition,
      clockNow: () => clock.currentTimeMillisUnsafe(),
      initialContext: undefined,
    })
    const decoded = yield* Effect.mapError(
      decodeBridgeSnapshot({ bridge: engine.bridge, json: outer.snapshot }),
      (error) => decodedSnapshotError(outer, error),
    )
    const mismatch = snapshotVersionError(definition, outer, decoded)
    if (mismatch !== undefined) return yield* mismatch
    const snapshot = restorePreconditions(definition, outer, decoded)
    if (Result.isFailure(snapshot)) return yield* snapshot.failure
    const bridgeActor = yield* startBridgeActor({ bridge: engine.bridge, snapshot: snapshot.success })
    const controlled = makeControlledActor(definition, engine, bridgeActor)
    yield* Effect.addFinalizer(() => Effect.sync(controlled.dispose))
    return controlled.actor
  })

const restoreImpl = <
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  R,
  Out,
  Err,
  OnDecisionErr,
>(
  machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  rawSnapshot: UnknownInput,
): Effect.Effect<
  ControlledActor<States, Events, Out, Err, OnDecisionErr>,
  SnapshotDecodeError | SnapshotVersionMismatchError,
  R | Scope.Scope
> => {
  const definition = definitionOrDie(machine)
  const program = Effect.gen(function*() {
    const envelope = yield* checkedEnvelopeOf(definition, rawSnapshot)
    const actor = yield* restoreWithEnvelope(definition, envelope)
    return unchecked<ControlledActor<States, Events, Out, Err, OnDecisionErr>>(actor)
  })
  return unchecked<
    Effect.Effect<
      ControlledActor<States, Events, Out, Err, OnDecisionErr>,
      SnapshotDecodeError | SnapshotVersionMismatchError,
      R | Scope.Scope
    >
  >(program)
}

export const restore: {
  <
    Id extends string,
    Version extends number,
    Input extends Schema.Top,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
    rawSnapshot: UnknownInput,
  ): Effect.Effect<
    ControlledActor<States, Events, Out, Err, OnDecisionErr>,
    SnapshotDecodeError | SnapshotVersionMismatchError,
    R | Scope.Scope
  >
  (rawSnapshot: UnknownInput): <
    Id extends string,
    Version extends number,
    Input extends Schema.Top,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  ) => Effect.Effect<
    ControlledActor<States, Events, Out, Err, OnDecisionErr>,
    SnapshotDecodeError | SnapshotVersionMismatchError,
    R | Scope.Scope
  >
} = dual(2, restoreImpl)

const runUntilFinalImpl = <
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  R,
  Out,
  Err,
  OnDecisionErr,
>(
  machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  input: Schema.Schema.Type<Input>,
): Effect.Effect<Out, Err | Schema.SchemaError, R | Scope.Scope> =>
  Effect.flatMap(spawn(machine, input), (actor) => actor.awaitFinal)

export const runUntilFinal: {
  <
    Id extends string,
    Version extends number,
    Input extends Schema.Top,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
    input: Schema.Schema.Type<Input>,
  ): Effect.Effect<Out, Err | Schema.SchemaError, R | Scope.Scope>
  <Input extends Schema.Top>(
    input: Schema.Schema.Type<Input>,
  ): <
    Id extends string,
    Version extends number,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  ) => Effect.Effect<Out, Err | Schema.SchemaError, R | Scope.Scope>
} = dual(2, runUntilFinalImpl)

type KnownLayer<L extends Layer.Any> = UnknownInput extends Layer.Success<L> ? never : L

const runMainImpl = <
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  R,
  Out,
  Err,
  OnDecisionErr,
  L extends Layer.Layer<Exclude<NoInfer<R>, Scope.Scope>, never, never>,
>(
  machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  options: {
    readonly input: Schema.Schema.Type<Input>
    readonly layer: KnownLayer<L>
  },
): Promise<Out> => {
  const program = Effect.scoped(
    Effect.provide(
      runUntilFinal(machine, options.input),
      options.layer,
    ),
  )
  return Effect.runPromise(unchecked<Effect.Effect<Out, Err | Schema.SchemaError, never>>(program))
}

export const runMain: {
  <
    Id extends string,
    Version extends number,
    Input extends Schema.Top,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    R,
    Out,
    Err,
    OnDecisionErr,
    L extends Layer.Layer<Exclude<NoInfer<R>, Scope.Scope>, never, never>,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
    options: {
      readonly input: Schema.Schema.Type<Input>
      readonly layer: KnownLayer<L>
    },
  ): Promise<Out>
  <Input extends Schema.Top, R, L extends Layer.Layer<Exclude<NoInfer<R>, Scope.Scope>, never, never>>(options: {
    readonly input: Schema.Schema.Type<Input>
    readonly layer: KnownLayer<L>
  }): <
    Id extends string,
    Version extends number,
    States extends StateSchemas,
    Initial extends keyof States & string,
    Final extends readonly (keyof States & string)[],
    Events extends StateSchemas,
    Out,
    Err,
    OnDecisionErr,
  >(
    machine: SealedMachine<Id, Version, Input, States, Initial, Final, Events, R, Out, Err, OnDecisionErr>,
  ) => Promise<Out>
} = dual(2, runMainImpl)
