import { Effect, Result, Schema } from 'effect'
import type { RuntimeValue } from '../RuntimeValue.js'
import type {
  RuntimeAfterEntry,
  RuntimeDefinition,
  RuntimeEntry,
  RuntimeMutateEntry,
  RuntimeNotifyEntry,
  RuntimeOnEntry,
  RuntimeReadEntry,
} from './definition.js'
import { unchecked } from './unchecked.js'
import type { BridgeInvoke, BridgeMachine, BridgeState, BridgeTimer, BridgeTransitionFn } from './vendor-bridge.js'
import { createBridgeMachine, unwrapTaskError } from './vendor-bridge.js'

const HALTED_STATE = '__effect_machine_halted__'

/** @internal */
export type EngineOutcome =
  | {
    readonly kind: 'applied'
    readonly target: string
    readonly context: RuntimeValue
  }
  | {
    readonly kind: 'decisionError'
    readonly error: RuntimeValue
  }

/** @internal */
export interface EngineRuntime {
  readonly bridge: BridgeMachine
  readonly outcomes: WeakMap<object, EngineOutcome>
  readonly haltedError: { value: RuntimeValue }
  readonly isHalted: () => boolean
}

interface RuntimeState {
  readonly outcomes: WeakMap<object, EngineOutcome>
  readonly haltedError: { value: RuntimeValue }
  halted: boolean
}

const isRecord = (value: RuntimeValue): value is Record<string, RuntimeValue> =>
  typeof value === 'object' && value !== null

const property = (value: RuntimeValue, key: string): RuntimeValue => isRecord(value) ? value[key] : undefined

const isKnownTarget = (stateNames: ReadonlySet<string>, tag: RuntimeValue): tag is string =>
  typeof tag === 'string' && stateNames.has(tag)

const directiveFailure = (stateNames: ReadonlySet<string>, tag: RuntimeValue): EngineOutcome | undefined => {
  if (isKnownTarget(stateNames, tag)) return undefined
  return { kind: 'decisionError', error: new Error('Unknown transition target') }
}

const directiveOutcome = (
  stateNames: ReadonlySet<string>,
  directive: RuntimeValue,
): EngineOutcome => {
  const tag = property(directive, '_tag')
  const failure = directiveFailure(stateNames, tag)
  if (failure !== undefined) return failure
  return { kind: 'applied', target: unchecked<string>(tag), context: property(directive, 'context') }
}

const resultFailureOutcome = (result: RuntimeValue): EngineOutcome => {
  const checked = unchecked<Result.Result<RuntimeValue, RuntimeValue>>(result)
  if (Result.isFailure(checked)) return { kind: 'decisionError', error: checked.failure }
  return { kind: 'decisionError', error: new Error('Decision did not return a Result') }
}

const resultOutcome = (
  stateNames: ReadonlySet<string>,
  result: RuntimeValue,
): EngineOutcome => {
  const checked = unchecked<Result.Result<RuntimeValue, RuntimeValue>>(result)
  if (Result.isSuccess(checked)) return directiveOutcome(stateNames, checked.success)
  return resultFailureOutcome(checked)
}

const decodeOutcome = (schema: Schema.Top, raw: RuntimeValue): Result.Result<RuntimeValue, RuntimeValue> =>
  Schema.decodeResult(unchecked<Schema.Codec<RuntimeValue, RuntimeValue, never, never>>(schema))(raw)

const decodeValue = (
  schema: Schema.Top | undefined,
  raw: RuntimeValue,
): Result.Result<RuntimeValue, RuntimeValue> => {
  if (schema === undefined) return Result.succeed(raw)
  return decodeOutcome(schema, raw)
}

type Evaluator = (context: RuntimeValue, event: RuntimeValue, eventKey: object | undefined) => EngineOutcome | undefined

const makeTransition = (runtime: RuntimeState, evaluator: Evaluator): BridgeTransitionFn => (context, event) => {
  const outcome = outcomeFor(runtime, evaluator, context, event)
  if (outcome === undefined) return undefined
  if (outcome.kind === 'applied') {
    return { target: outcome.target, context: outcome.context }
  }
  runtime.halted = true
  runtime.haltedError.value = outcome.error
  return { target: HALTED_STATE }
}

const cachedOutcome = (
  runtime: RuntimeState,
  key: object | undefined,
): EngineOutcome | undefined => key === undefined ? undefined : runtime.outcomes.get(key)

const evaluateOutcome = (
  runtime: RuntimeState,
  evaluator: Evaluator,
  context: RuntimeValue,
  event: RuntimeValue,
  key: object | undefined,
): EngineOutcome | undefined => {
  const outcome = evaluator(context, event, key)
  if (key !== undefined && outcome !== undefined) runtime.outcomes.set(key, outcome)
  return outcome
}

const eventKeyOf = (event: RuntimeValue): object | undefined => isRecord(event) ? event : undefined

const outcomeFor = (
  runtime: RuntimeState,
  evaluator: Evaluator,
  context: RuntimeValue,
  event: RuntimeValue,
): EngineOutcome | undefined => {
  const key = eventKeyOf(event)
  const existing = cachedOutcome(runtime, key)
  if (existing !== undefined) return existing
  return evaluateOutcome(runtime, evaluator, context, event, key)
}

const makeOnEvaluation = (
  entry: RuntimeOnEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue, event: RuntimeValue): EngineOutcome => {
  const result = entry.decide.decide({ context, event })
  return resultOutcome(stateNames, result)
}

const readDecodedFailure = (
  entry: RuntimeReadEntry,
  stateNames: ReadonlySet<string>,
  context: RuntimeValue,
  error: RuntimeValue,
): EngineOutcome => {
  if (entry.onTaskError === undefined) return { kind: 'decisionError', error }
  return directiveOutcome(stateNames, entry.onTaskError(error, context))
}

const makeReadDoneEvaluation = (
  entry: RuntimeReadEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue, event: RuntimeValue): EngineOutcome => {
  const decoded = decodeValue(entry.decode, property(event, 'output'))
  if (Result.isFailure(decoded)) return readDecodedFailure(entry, stateNames, context, decoded.failure)
  const result = entry.decide.decide({ context, value: decoded.success })
  return resultOutcome(stateNames, result)
}

const taskErrorOutcome = (
  onTaskError: RuntimeReadEntry['onTaskError'],
  stateNames: ReadonlySet<string>,
  context: RuntimeValue,
  error: RuntimeValue,
): EngineOutcome => {
  if (onTaskError === undefined) return { kind: 'decisionError', error }
  return directiveOutcome(stateNames, onTaskError(error, context))
}

const makeReadErrorEvaluation = (
  entry: RuntimeReadEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue, event: RuntimeValue): EngineOutcome =>
  taskErrorOutcome(entry.onTaskError, stateNames, context, unwrapTaskError(property(event, 'error')))

const makeMutateDoneEvaluation = (
  entry: RuntimeMutateEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue, event: RuntimeValue): EngineOutcome =>
  directiveOutcome(stateNames, entry.onDone(property(event, 'output'), context))

const makeMutateErrorEvaluation = (
  entry: RuntimeMutateEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue, event: RuntimeValue): EngineOutcome =>
  taskErrorOutcome(entry.onTaskError, stateNames, context, unwrapTaskError(property(event, 'error')))

const afterDecision = (
  entry: RuntimeAfterEntry,
  stateNames: ReadonlySet<string>,
  context: RuntimeValue,
): EngineOutcome => {
  if (entry.decide === undefined) {
    return { kind: 'decisionError', error: new Error('Machine.after requires to or decide') }
  }
  return resultOutcome(stateNames, entry.decide.decide(context))
}

const makeAfterEvaluation = (
  entry: RuntimeAfterEntry,
  stateNames: ReadonlySet<string>,
) =>
(context: RuntimeValue): EngineOutcome => {
  if (entry.to !== undefined) return directiveOutcome(stateNames, entry.to(context))
  return afterDecision(entry, stateNames, context)
}

const notifyInvokeOf = (id: string, entry: RuntimeNotifyEntry): BridgeInvoke => ({
  id,
  run: (context) => Effect.as(entry.run(context), undefined),
})

const readInvokeOf = (
  id: string,
  entry: RuntimeReadEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): BridgeInvoke => ({
  id,
  run: (context) => entry.run(context),
  onDone: makeTransition(runtime, makeReadDoneEvaluation(entry, stateNames)),
  onError: makeTransition(runtime, makeReadErrorEvaluation(entry, stateNames)),
})

const mutateInvokeOf = (
  id: string,
  entry: RuntimeMutateEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): BridgeInvoke => ({
  id,
  run: (context) => entry.run(context, entry.idempotencyKey(context)),
  onDone: makeTransition(runtime, makeMutateDoneEvaluation(entry, stateNames)),
  onError: makeTransition(runtime, makeMutateErrorEvaluation(entry, stateNames)),
})

const nonReadInvokeOf = (
  id: string,
  entry: RuntimeMutateEntry | RuntimeNotifyEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): BridgeInvoke =>
  entry.kind === 'mutate'
    ? mutateInvokeOf(id, entry, runtime, stateNames)
    : notifyInvokeOf(id, entry)

const invokeOfKind = (
  id: string,
  entry: RuntimeReadEntry | RuntimeMutateEntry | RuntimeNotifyEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): BridgeInvoke =>
  entry.kind === 'read'
    ? readInvokeOf(id, entry, runtime, stateNames)
    : nonReadInvokeOf(id, entry, runtime, stateNames)

const invokeFor = (
  stateName: string,
  entry: RuntimeReadEntry | RuntimeMutateEntry | RuntimeNotifyEntry,
  index: number,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): BridgeInvoke => invokeOfKind(`${stateName}:${entry.kind}:${index}`, entry, runtime, stateNames)

interface StateConfigBuild {
  readonly on: Record<string, BridgeTransitionFn>
  readonly after: BridgeTimer[]
  readonly invoke: BridgeInvoke[]
  timerIndex: number
  taskIndex: number
}

const addOnEntry = (
  build: StateConfigBuild,
  entry: RuntimeOnEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): void => {
  if (entry.eventKey in build.on) return
  build.on[entry.eventKey] = makeTransition(runtime, makeOnEvaluation(entry, stateNames))
}

const delayOf = (entry: RuntimeAfterEntry, context: RuntimeValue, clockNow: () => number): number => {
  const at = entry.at(context)
  if (!Number.isFinite(at)) return 0
  return Math.max(0, at - clockNow())
}

const addAfterEntry = (
  build: StateConfigBuild,
  stateName: string,
  entry: RuntimeAfterEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): void => {
  build.timerIndex++
  const evaluator = makeAfterEvaluation(entry, stateNames)
  let scheduledAt: number | undefined
  build.after.push({
    name: `${stateName}:after:${build.timerIndex}`,
    delay: (context) => {
      scheduledAt = entry.at(context)
      return delayOf(entry, context, clockNow)
    },
    transition: makeTransition(runtime, (context) => {
      const currentAt = entry.at(context)
      if (!Number.isFinite(currentAt) || (scheduledAt !== undefined && currentAt !== scheduledAt)) return undefined
      return evaluator(context)
    }),
  })
}

const addTaskEntry = (
  build: StateConfigBuild,
  stateName: string,
  entry: RuntimeReadEntry | RuntimeMutateEntry | RuntimeNotifyEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
): void => {
  build.invoke.push(invokeFor(stateName, entry, build.taskIndex, runtime, stateNames))
  build.taskIndex++
}

const applyAfterEntry = (
  build: StateConfigBuild,
  stateName: string,
  entry: RuntimeAfterEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): void => {
  addAfterEntry(build, stateName, entry, runtime, stateNames, clockNow)
}

const applyScheduledOrTaskEntry = (
  build: StateConfigBuild,
  stateName: string,
  entry: Exclude<RuntimeEntry, RuntimeOnEntry>,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): void => {
  if (entry.kind === 'after') {
    applyAfterEntry(build, stateName, entry, runtime, stateNames, clockNow)
    return
  }
  addTaskEntry(build, stateName, entry, runtime, stateNames)
}

const applyEntry = (
  build: StateConfigBuild,
  stateName: string,
  entry: RuntimeEntry,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): void => {
  if (entry.kind === 'on') {
    addOnEntry(build, entry, runtime, stateNames)
    return
  }
  applyScheduledOrTaskEntry(build, stateName, entry, runtime, stateNames, clockNow)
}

const entriesOfState = (definition: RuntimeDefinition, stateName: string): readonly RuntimeEntry[] =>
  definition.entriesByState[stateName] ?? []

const activeStateOf = (
  definition: RuntimeDefinition,
  stateName: string,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): BridgeState => {
  const build: StateConfigBuild = { on: {}, after: [], invoke: [], timerIndex: 0, taskIndex: 0 }
  for (const entry of entriesOfState(definition, stateName)) {
    applyEntry(build, stateName, entry, runtime, stateNames, clockNow)
  }
  return { final: false, on: build.on, after: build.after, invoke: build.invoke }
}

const terminalStateOf = (
  definition: RuntimeDefinition,
  stateName: string,
): BridgeState => {
  const handler = definition.terminalHandlers[stateName]
  if (handler === undefined) {
    return {
      final: true,
      finalOutput: () => Result.fail(new Error(`Missing terminal handler for ${stateName}`)),
    }
  }
  return { final: true, finalOutput: (context) => handler(context) }
}

const stateOf = (
  definition: RuntimeDefinition,
  stateName: string,
  runtime: RuntimeState,
  stateNames: ReadonlySet<string>,
  clockNow: () => number,
): BridgeState => {
  if (definition.final.includes(stateName)) return terminalStateOf(definition, stateName)
  return activeStateOf(definition, stateName, runtime, stateNames, clockNow)
}

/** @internal */
export const buildEngineBridge = (options: {
  readonly definition: RuntimeDefinition
  readonly clockNow: () => number
  readonly initialContext: RuntimeValue
}): EngineRuntime => {
  const { definition, clockNow, initialContext } = options
  const runtime: RuntimeState = {
    outcomes: new WeakMap(),
    haltedError: { value: new Error('Controlled actor halted') },
    halted: false,
  }
  const stateNames = new Set(Object.keys(definition.states))
  const states = Object.fromEntries(
    Object.keys(definition.states).map((stateName) => [
      stateName,
      stateOf(definition, stateName, runtime, stateNames, clockNow),
    ]),
  )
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

const arrayStateName = (value: readonly RuntimeValue[]): string | undefined => {
  const first = value[0]
  return typeof first === 'string' ? first : undefined
}

const arrayStateNameOrUnknown = (value: readonly RuntimeValue[]): string => arrayStateName(value) ?? 'unknown'

const nonStringStateName = (snapshotValue: RuntimeValue): string =>
  Array.isArray(snapshotValue) ? arrayStateNameOrUnknown(snapshotValue) : 'unknown'

/** @internal */
export const stateNameOf = (snapshotValue: RuntimeValue): string =>
  typeof snapshotValue === 'string' ? snapshotValue : nonStringStateName(snapshotValue)
