import { Clock, Context, Effect, Result, Schema } from 'effect'
import type { Layer, Scope } from 'effect'
import { isSchemaError, SchemaError } from 'effect/Schema'
import type { ControlledActor } from './ControlledActor.js'
import { type ActorStopped, type Applied, type EventDecodeRejected, type TransitionRejected } from './errors.js'
import { definitionOfSealed, type RuntimeDefinition } from './internal/definition.js'
import { buildEngineBridge, type EngineRuntime, stateNameOf } from './internal/engine.js'
import {
  type BridgeActor,
  type BridgeReceipt,
  type BridgeSnapshot,
  decodeBridgeSnapshot,
  encodeBridgeSnapshot,
  startBridgeActor,
} from './internal/vendor-bridge.js'
import type { SealedMachine, StateSchemas } from './Machine.js'
import type { SnapshotWire } from './Snapshot.js'
import { SnapshotDecodeError, SnapshotVersionMismatchError } from './Snapshot.js'

const EnvelopeSchema = Schema.Struct({
  machineId: Schema.String,
  version: Schema.Number,
  snapshot: Schema.String,
})

const failureSchemaError = (): SchemaError => {
  const result = Schema.decodeUnknownResult(Schema.String)(undefined)
  if (Result.isFailure(result)) return result.failure
  return new SchemaError({} as never)
}

const asSchemaError = (error: unknown): SchemaError => isSchemaError(error) ? error : failureSchemaError()

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const decodeEvent = (
  definition: RuntimeDefinition,
  rawEvent: unknown,
): Result.Result<object, SchemaError> => {
  if (!isObject(rawEvent)) {
    const failed = Schema.decodeUnknownResult(EnvelopeSchema)(rawEvent)
    return Result.isFailure(failed) ? Result.fail(failed.failure) : Result.fail(failureSchemaError())
  }
  const type = rawEvent['type']
  if (typeof type !== 'string') {
    const failed = Schema.decodeUnknownResult(EnvelopeSchema)(rawEvent)
    return Result.isFailure(failed) ? Result.fail(failed.failure) : Result.fail(failureSchemaError())
  }
  const schema = definition.events[type]
  if (schema === undefined) {
    return Result.fail(failureSchemaError())
  }
  const decoded = Schema.decodeUnknownResult(schema as never)(rawEvent) as Result.Result<unknown, SchemaError>
  if (Result.isFailure(decoded)) return Result.fail(decoded.failure)
  const value = decoded.success
  return Result.succeed(isObject(value) ? { ...value, type } : { type })
}

const interpretFinal = (snapshot: BridgeSnapshot): Effect.Effect<unknown, unknown, never> => {
  if (snapshot.status === 'error') return Effect.die(snapshot.error)
  if (snapshot.status !== 'done') {
    return Effect.die(new Error(`Controlled actor stopped before reaching a final state (${snapshot.status})`))
  }
  const output = snapshot.output
  if (Result.isSuccess(output as Result.Result<unknown, unknown>)) {
    return Effect.succeed((output as Result.Success<unknown, unknown>).success)
  }
  if (Result.isFailure(output as Result.Result<unknown, unknown>)) {
    return Effect.fail((output as Result.Failure<unknown, unknown>).failure)
  }
  return Effect.die(new Error('Final state did not produce a Result'))
}

interface PendingSend {
  readonly event: object
  readonly resume: (
    effect: Effect.Effect<
      Applied<string, unknown>,
      TransitionRejected<unknown> | ActorStopped | EventDecodeRejected | unknown
    >,
  ) => void
}

const makeControlledActor = (
  definition: RuntimeDefinition,
  engine: EngineRuntime,
  bridgeActor: BridgeActor,
): {
  readonly actor: ControlledActor<StateSchemas, StateSchemas, unknown, unknown, unknown>
  readonly dispose: () => void
} => {
  const pendingSends = new Map<object, PendingSend>()
  const finalWaiters = new Set<(snapshot: BridgeSnapshot) => void>()
  let logicalStopped = false
  let settled: BridgeSnapshot | undefined
  let lastSnapshotRef: unknown = bridgeActor.getSnapshotRef()

  const resolvePending = (receipt: BridgeReceipt): void => {
    const event = receipt.event
    if (!isObject(event)) return
    const pending = pendingSends.get(event)
    if (pending === undefined) return
    pendingSends.delete(event)
    const outcome = engine.outcomes.get(event)
    if (outcome?.kind === 'decisionError') {
      pending.resume(Effect.fail(outcome.error))
      return
    }
    if (receipt.snapshotRef === lastSnapshotRef) {
      pending.resume(Effect.fail({
        _tag: 'TransitionRejected',
        currentState: stateNameOf(receipt.snapshot.value),
        event: pending.event,
      }))
      return
    }
    pending.resume(Effect.succeed({
      _tag: 'Applied',
      state: stateNameOf(receipt.snapshot.value),
      context: receipt.snapshot.context,
    }))
  }

  const settle = (snapshot: BridgeSnapshot): void => {
    logicalStopped = true
    settled = snapshot
    queueMicrotask(() => {
      for (const [eventKey, pending] of pendingSends) {
        pendingSends.delete(eventKey)
        const outcome = engine.outcomes.get(eventKey)
        if (outcome?.kind === 'decisionError') {
          pending.resume(Effect.fail(outcome.error))
        } else {
          pending.resume(Effect.fail({ _tag: 'ActorStopped' }))
        }
      }
      for (const waiter of [...finalWaiters]) {
        finalWaiters.delete(waiter)
        waiter(snapshot)
      }
    })
  }

  const unsubscribeTransaction = bridgeActor.onTransaction((receipt) => {
    resolvePending(receipt)
    lastSnapshotRef = receipt.snapshotRef
  })
  const unsubscribeSettled = bridgeActor.onSettled(settle)

  const send = (rawEvent: unknown) =>
    Effect.suspend(() => {
      if (logicalStopped || engine.isHalted()) {
        return Effect.fail<ActorStopped>({ _tag: 'ActorStopped' })
      }
      const decoded = decodeEvent(definition, rawEvent)
      if (Result.isFailure(decoded)) {
        return Effect.fail<EventDecodeRejected>({
          _tag: 'EventDecodeRejected',
          rawEvent,
          issue: decoded.failure,
        })
      }
      const event = decoded.success
      if (logicalStopped || engine.isHalted()) {
        return Effect.fail<ActorStopped>({ _tag: 'ActorStopped' })
      }
      return Effect.callback<
        Applied<string, unknown>,
        TransitionRejected<unknown> | ActorStopped | EventDecodeRejected | unknown
      >((resume) => {
        if (logicalStopped || engine.isHalted()) {
          resume(Effect.fail({ _tag: 'ActorStopped' }))
          return
        }
        const pending: PendingSend = { event, resume }
        pendingSends.set(event, pending)
        bridgeActor.send(event)
        return Effect.sync(() => {
          pendingSends.delete(event)
        })
      })
    })

  const awaitFinal = () =>
    Effect.callback<unknown, unknown>((resume) => {
      if (settled !== undefined) {
        resume(interpretFinal(settled))
        return
      }
      const waiter = (snapshot: BridgeSnapshot) => {
        resume(interpretFinal(snapshot))
      }
      finalWaiters.add(waiter)
      return Effect.sync(() => {
        finalWaiters.delete(waiter)
      })
    })

  const snapshot = (): Effect.Effect<SnapshotWire, SchemaError, never> =>
    Effect.mapError(
      encodeBridgeSnapshot(engine.bridge, bridgeActor.getPersistedSnapshot()),
      asSchemaError,
    ).pipe(Effect.map((encoded) => ({
      machineId: definition.id,
      version: definition.version,
      snapshot: encoded,
    })))

  const actor = {
    send,
    snapshot,
    awaitFinal,
  } as unknown as ControlledActor<StateSchemas, StateSchemas, unknown, unknown, unknown>

  return {
    actor,
    dispose: () => {
      unsubscribeTransaction()
      unsubscribeSettled()
    },
  }
}

interface InternalStart {
  readonly actor: ControlledActor<StateSchemas, StateSchemas, unknown, unknown, unknown>
  readonly dispose: () => void
}

const startRuntime = (
  definition: RuntimeDefinition,
  initialContext: unknown,
  snapshot: unknown | undefined,
): Effect.Effect<InternalStart, never, Scope.Scope> =>
  Effect.gen(function*() {
    const context = yield* Effect.context<never>()
    const clock = Context.get(context, Clock.Clock) as unknown as {
      readonly currentTimeMillisUnsafe: () => number
    }
    const engine = buildEngineBridge(definition, () => clock.currentTimeMillisUnsafe(), initialContext)
    const bridgeActor = yield* startBridgeActor(
      engine.bridge,
      snapshot === undefined ? undefined : { snapshot },
    )
    const controlled = makeControlledActor(definition, engine, bridgeActor)
    yield* Effect.addFinalizer(() => Effect.sync(controlled.dispose))
    return { actor: controlled.actor, dispose: controlled.dispose }
  })

const definitionOrDie = (machine: unknown): RuntimeDefinition => {
  if (typeof machine !== 'object' || machine === null) {
    throw new Error('expected a SealedMachine from Machine.finalize')
  }
  const definition = definitionOfSealed.get(machine)
  if (definition === undefined) {
    throw new Error('expected a SealedMachine from Machine.finalize')
  }
  return definition
}

export const spawn = <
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
  const program = Effect.gen(function*() {
    const decoded = yield* Schema.decodeUnknownEffect(definition.input)(
      input,
    ) as Effect.Effect<unknown, SchemaError, never>
    const initialContext = definition.context(decoded)
    const started = yield* startRuntime(definition, initialContext, undefined)
    return started.actor
  })
  return program as unknown as Effect.Effect<
    ControlledActor<States, Events, Out, Err, OnDecisionErr>,
    Schema.SchemaError,
    R | Scope.Scope
  >
}

export const restore = <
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
  rawSnapshot: unknown,
): Effect.Effect<
  ControlledActor<States, Events, Out, Err, OnDecisionErr>,
  SnapshotDecodeError | SnapshotVersionMismatchError,
  R | Scope.Scope
> => {
  const definition = definitionOrDie(machine)
  const program = Effect.gen(function*() {
    const envelope = Schema.decodeUnknownResult(EnvelopeSchema)(rawSnapshot)
    if (Result.isFailure(envelope)) {
      return yield* Effect.fail(
        new SnapshotDecodeError({
          machineId: definition.id,
          issue: envelope.failure,
        }),
      )
    }
    const outer = envelope.success
    if (outer.machineId !== definition.id || outer.version !== definition.version) {
      return yield* Effect.fail(
        new SnapshotVersionMismatchError({
          expectedMachineId: definition.id,
          actualMachineId: outer.machineId,
          expectedVersion: definition.version,
          actualVersion: outer.version,
        }),
      )
    }
    const context = yield* Effect.context<never>()
    const clock = Context.get(context, Clock.Clock) as unknown as {
      readonly currentTimeMillisUnsafe: () => number
    }
    const engine = buildEngineBridge(definition, () => clock.currentTimeMillisUnsafe(), undefined)
    const decoded = yield* Effect.mapError(
      decodeBridgeSnapshot(engine.bridge, outer.snapshot),
      (error) =>
        new SnapshotDecodeError({
          machineId: outer.machineId,
          issue: asSchemaError(error),
        }),
    )
    if (
      decoded.machineId !== definition.id ||
      decoded.machineId !== outer.machineId ||
      decoded.machineVersion !== definition.version ||
      decoded.machineVersion !== outer.version
    ) {
      return yield* Effect.fail(
        new SnapshotVersionMismatchError({
          expectedMachineId: definition.id,
          actualMachineId: decoded.machineId,
          expectedVersion: definition.version,
          actualVersion: decoded.machineVersion,
        }),
      )
    }
    const bridgeActor = yield* startBridgeActor(engine.bridge, { snapshot: decoded.snapshot })
    const controlled = makeControlledActor(definition, engine, bridgeActor)
    yield* Effect.addFinalizer(() => Effect.sync(controlled.dispose))
    return controlled.actor
  })
  return program as unknown as Effect.Effect<
    ControlledActor<States, Events, Out, Err, OnDecisionErr>,
    SnapshotDecodeError | SnapshotVersionMismatchError,
    R | Scope.Scope
  >
}

export const runUntilFinal = <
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
): Effect.Effect<Out, Err | Schema.SchemaError, R | Scope.Scope> => {
  const program = Effect.flatMap(spawn(machine, input), (actor) => actor.awaitFinal())
  return program
}

export const runMain = <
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
  options: {
    readonly input: Schema.Schema.Type<Input>
    readonly layer: Layer.Layer<Exclude<R, Scope.Scope>, never, never>
  },
): Promise<Out> => {
  const program = Effect.scoped(
    Effect.provide(
      runUntilFinal(machine, options.input),
      options.layer,
    ),
  )
  return Effect.runPromise(program as Effect.Effect<Out, Err | Schema.SchemaError, never>)
}
