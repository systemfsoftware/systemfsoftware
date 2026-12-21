import { Result, Schema } from 'effect'
import type {
  RuntimeAfterEntry,
  RuntimeDefinition,
  RuntimeMutateEntry,
  RuntimeNotifyEntry,
  RuntimeOnEntry,
  RuntimeReadEntry,
} from './definition.js'
import type { BridgeInvoke, BridgeMachine, BridgeState, BridgeTimer, BridgeTransitionFn } from './vendor-bridge.js'
import { createBridgeMachine, unwrapTaskError } from './vendor-bridge.js'

const HALTED_STATE = '__effect_machine_halted__'

export type EngineOutcome =
  | {
    readonly kind: 'applied'
    readonly target: string
    readonly context: unknown
  }
  | {
    readonly kind: 'decisionError'
    readonly error: unknown
  }

export interface EngineRuntime {
  readonly bridge: BridgeMachine
  readonly outcomes: WeakMap<object, EngineOutcome>
  readonly haltedError: { value: unknown }
  readonly isHalted: () => boolean
}

interface RuntimeState {
  readonly outcomes: WeakMap<object, EngineOutcome>
  readonly haltedError: { value: unknown }
  halted: boolean
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

const property = (value: unknown, key: string): unknown => {
  if (!isObject(value)) return undefined
  return Reflect.get(value, key)
}

const directiveOutcome = (
  stateNames: ReadonlySet<string>,
  directive: unknown,
): EngineOutcome => {
  const tag = property(directive, '_tag')
  const context = property(directive, 'context')
  if (typeof tag !== 'string' || !stateNames.has(tag)) {
    return { kind: 'decisionError', error: new Error(`Unknown transition target: ${String(tag)}`) }
  }
  return { kind: 'applied', target: tag, context }
}

const resultOutcome = (
  stateNames: ReadonlySet<string>,
  result: unknown,
): EngineOutcome => {
  if (Result.isSuccess(result as Result.Result<unknown, unknown>)) {
    return directiveOutcome(stateNames, (result as Result.Success<unknown, unknown>).success)
  }
  if (Result.isFailure(result as Result.Result<unknown, unknown>)) {
    return { kind: 'decisionError', error: (result as Result.Failure<unknown, unknown>).failure }
  }
  return { kind: 'decisionError', error: new Error('Decision did not return a Result') }
}

const decodeValue = (
  schema: Schema.Schema<unknown> | undefined,
  raw: unknown,
): Result.Result<unknown, unknown> => {
  if (schema === undefined) return Result.succeed(raw)
  return Schema.decodeUnknownResult(schema as never)(raw)
}

const makeTransition = (
  runtime: RuntimeState,
  evaluator: (context: unknown, event: unknown, eventKey: object | undefined) => EngineOutcome,
): BridgeTransitionFn =>
(context, event) => {
  const outcome = outcomeFor(runtime, evaluator, context, event)
  if (outcome.kind === 'applied') {
    return { target: outcome.target, context: outcome.context }
  }
  runtime.halted = true
  runtime.haltedError.value = outcome.error
  return { target: HALTED_STATE }
}

const outcomeFor = (
  runtime: RuntimeState,
  evaluator: (context: unknown, event: unknown, eventKey: object | undefined) => EngineOutcome,
  context: unknown,
  event: unknown,
): EngineOutcome => {
  const key = isObject(event) ? event : undefined
  if (key !== undefined) {
    const existing = runtime.outcomes.get(key)
    if (existing !== undefined) return existing
  }
  const outcome = evaluator(context, event, key)
  if (key !== undefined) runtime.outcomes.set(key, outcome)
  return outcome
}

const makeOnEvaluation = (
  entry: RuntimeOnEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown, event: unknown): EngineOutcome => {
  const result = entry.decide.decide({ context, event })
  return resultOutcome(stateNames, result)
}

const makeReadDoneEvaluation = (
  entry: RuntimeReadEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown, event: unknown): EngineOutcome => {
  const raw = property(event, 'output')
  const decoded = decodeValue(entry.decode, raw)
  if (Result.isFailure(decoded)) {
    if (entry.onTaskError !== undefined) {
      return directiveOutcome(stateNames, entry.onTaskError(decoded.failure, context))
    }
    return { kind: 'decisionError', error: decoded.failure }
  }
  const result = entry.decide.decide({ context, value: decoded.success })
  return resultOutcome(stateNames, result)
}

const makeReadErrorEvaluation = (
  entry: RuntimeReadEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown, event: unknown): EngineOutcome => {
  const error = unwrapTaskError(property(event, 'error'))
  if (entry.onTaskError === undefined) {
    return { kind: 'decisionError', error }
  }
  return directiveOutcome(stateNames, entry.onTaskError(error, context))
}

const makeMutateDoneEvaluation = (
  entry: RuntimeMutateEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown, event: unknown): EngineOutcome =>
  directiveOutcome(stateNames, entry.onDone(property(event, 'output'), context))

const makeMutateErrorEvaluation = (
  entry: RuntimeMutateEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown, event: unknown): EngineOutcome => {
  const error = unwrapTaskError(property(event, 'error'))
  if (entry.onTaskError === undefined) {
    return { kind: 'decisionError', error }
  }
  return directiveOutcome(stateNames, entry.onTaskError(error, context))
}

const makeAfterEvaluation = (
  entry: RuntimeAfterEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: unknown): EngineOutcome => {
  if (entry.to !== undefined) {
    return directiveOutcome(stateNames, entry.to(context))
  }
  if (entry.decide !== undefined) {
    return resultOutcome(stateNames, entry.decide.decide(context))
  }
  return { kind: 'decisionError', error: new Error('Machine.after requires to or decide') }
}

const invokeFor = (
  stateName: string,
  entry: RuntimeReadEntry | RuntimeMutateEntry | RuntimeNotifyEntry,
  index: number,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): BridgeInvoke => {
  const id = `${stateName}:${entry.kind}:${index}`
  if (entry.kind === 'notify') {
    return {
      id,
      run: (context) => entry.run(context),
    }
  }
  if (entry.kind === 'read') {
    return {
      id,
      run: (context) => entry.run(context),
      onDone: makeTransition(runtime, makeReadDoneEvaluation(entry, stateNames)),
      onError: makeTransition(runtime, makeReadErrorEvaluation(entry, stateNames)),
    }
  }
  void clockNow
  return {
    id,
    run: (context) => {
      void entry.idempotencyKey(context)
      return entry.run(context)
    },
    onDone: makeTransition(runtime, makeMutateDoneEvaluation(entry, stateNames)),
    onError: makeTransition(runtime, makeMutateErrorEvaluation(entry, stateNames)),
  }
}

export const buildEngineBridge = (
  definition: RuntimeDefinition,
  clockNow: () => number,
  initialContext: unknown,
): EngineRuntime => {
  const runtime: RuntimeState = {
    outcomes: new WeakMap(),
    haltedError: { value: new Error('Controlled actor halted') },
    halted: false,
  }
  const stateNames = new Set(Object.keys(definition.states))
  const states: Record<string, BridgeState> = {}
  for (const [stateName] of Object.entries(definition.states)) {
    const final = definition.final.includes(stateName)
    if (final) {
      const handler = definition.terminalHandlers[stateName]
      states[stateName] = {
        final: true,
        finalOutput: handler === undefined
          ? () => Result.fail(new Error(`Missing terminal handler for ${stateName}`))
          : (context) => handler(context),
      }
      continue
    }
    const entries = definition.entriesByState[stateName] ?? []
    const on: Record<string, BridgeTransitionFn> = {}
    const after: BridgeTimer[] = []
    const invoke: BridgeInvoke[] = []
    let timerIndex = 0
    let taskIndex = 0
    for (const entry of entries) {
      if (entry.kind === 'on') {
        if (!(entry.eventKey in on)) {
          on[entry.eventKey] = makeTransition(runtime, makeOnEvaluation(entry, stateNames))
        }
      } else if (entry.kind === 'after') {
        timerIndex++
        const evaluator = makeAfterEvaluation(entry, stateNames)
        after.push({
          name: `${stateName}:after:${timerIndex}`,
          delay: (context) => {
            const at = entry.at(context)
            const now = clockNow()
            if (!Number.isFinite(at)) return 0
            return Math.max(0, at - now)
          },
          transition: makeTransition(runtime, (context) => evaluator(context)),
        })
      } else {
        invoke.push(invokeFor(stateName, entry, taskIndex++, runtime, stateNames, clockNow))
      }
    }
    const state: BridgeState = {
      final: false,
      on,
      ...(after.length > 0 ? { after } : {}),
      ...(invoke.length > 0 ? { invoke } : {}),
    }
    states[stateName] = state
  }
  states[HALTED_STATE] = {
    final: true,
    finalOutput: () => Result.fail(runtime.haltedError.value),
  }
  const bridge = createBridgeMachine({
    id: definition.id,
    version: definition.version,
    initial: definition.initial,
    context: initialContext,
    states,
  })
  return {
    bridge,
    outcomes: runtime.outcomes,
    haltedError: runtime.haltedError,
    isHalted: () => runtime.halted,
  }
}

export const stateNameOf = (snapshotValue: unknown): string =>
  typeof snapshotValue === 'string'
    ? snapshotValue
    : Array.isArray(snapshotValue) && typeof snapshotValue[0] === 'string'
    ? snapshotValue[0]
    : String(snapshotValue)
