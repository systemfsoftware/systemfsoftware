import type { Effect, Schema } from 'effect'
import type * as Result from 'effect/Result'
import type { LateRejectionEvent } from '../errors.js'
import type { RuntimeValue } from '../RuntimeValue.js'
import type { TransitionDirective } from '../Transition.js'

/** @internal */
export type AnyWorkflow = {
  readonly decide: (command: RuntimeValue) => Result.Result<RuntimeValue, RuntimeValue>
}

/** @internal */
export type AnyDirective = Pick<TransitionDirective<string, RuntimeValue>, '_tag' | 'context'>

/** @internal */
export interface RuntimeReadEntry {
  readonly kind: 'read'
  readonly name?: string | undefined
  readonly run: (context: RuntimeValue) => Effect.Effect<RuntimeValue, RuntimeValue, RuntimeValue>
  readonly decode?: Schema.Schema<RuntimeValue> | undefined
  readonly decide: AnyWorkflow
  readonly onTaskError?: ((error: RuntimeValue, context: RuntimeValue) => AnyDirective) | undefined
}

/** @internal */
export interface RuntimeMutateEntry {
  readonly kind: 'mutate'
  readonly name?: string | undefined
  readonly idempotencyKey: (context: RuntimeValue) => string
  readonly run: (
    context: RuntimeValue,
    idempotencyKey: string,
  ) => Effect.Effect<RuntimeValue, RuntimeValue, RuntimeValue>
  readonly onDone: (value: RuntimeValue, context: RuntimeValue) => AnyDirective
  readonly onTaskError?: ((error: RuntimeValue, context: RuntimeValue) => AnyDirective) | undefined
}

/** @internal */
export interface RuntimeNotifyEntry {
  readonly kind: 'notify'
  readonly name?: string | undefined
  readonly run: (context: RuntimeValue) => Effect.Effect<void, never, RuntimeValue>
}

/** @internal */
export interface RuntimeOnEntry {
  readonly kind: 'on'
  readonly eventKey: string
  readonly decide: AnyWorkflow
}

/** @internal */
export interface RuntimeAfterEntry {
  readonly kind: 'after'
  readonly name: string
  readonly at: (context: RuntimeValue) => number
  readonly to?: ((context: RuntimeValue) => AnyDirective) | undefined
  readonly decide?: AnyWorkflow | undefined
}

/** @internal */
export type RuntimeEntry =
  | RuntimeReadEntry
  | RuntimeMutateEntry
  | RuntimeNotifyEntry
  | RuntimeOnEntry
  | RuntimeAfterEntry

/** @internal */
export interface RuntimeDefinition {
  readonly id: string
  readonly version: number
  readonly input: Schema.Schema<RuntimeValue>
  readonly states: Record<string, Schema.Schema<RuntimeValue>>
  readonly initial: string
  readonly final: readonly string[]
  readonly events: Record<string, Schema.Schema<RuntimeValue>>
  readonly context: (input: RuntimeValue) => RuntimeValue
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, RuntimeValue>
  readonly entriesByState: Record<string, readonly RuntimeEntry[]>
  readonly terminalHandlers: Record<string, (context: RuntimeValue) => Result.Result<RuntimeValue, RuntimeValue>>
}

/** @internal */
export interface RuntimeDraft {
  readonly id: string
  readonly version: number
  readonly input: Schema.Schema<RuntimeValue>
  readonly states: Record<string, Schema.Schema<RuntimeValue>>
  readonly initial: string
  readonly final: readonly string[]
  readonly events: Record<string, Schema.Schema<RuntimeValue>>
  readonly context: (input: RuntimeValue) => RuntimeValue
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, RuntimeValue>
}

/** @internal */
export interface RuntimeWired extends RuntimeDraft {
  readonly entriesByState: Record<string, readonly RuntimeEntry[]>
}

/** @internal */
export const entriesOfResult = new WeakMap<object, readonly RuntimeEntry[]>()
/** @internal */
export const definitionOfSealed = new WeakMap<object, RuntimeDefinition>()
/** @internal */
export const draftOf = new WeakMap<object, RuntimeDraft>()
/** @internal */
export const wiredOf = new WeakMap<object, RuntimeWired>()

/** @internal */
export const keyedResult = (entries: readonly RuntimeEntry[]): object => {
  const result = {}
  entriesOfResult.set(result, entries)
  return result
}

const isObject = (value: RuntimeValue): value is object => typeof value === 'object' && value !== null

const objectOf = (value: RuntimeValue): object => {
  if (!isObject(value)) throw new Error('expected a Machine.entries result')
  return value
}

/** @internal */
export const entriesFrom = (value: RuntimeValue): readonly RuntimeEntry[] => {
  const entries = entriesOfResult.get(objectOf(value))
  if (entries === undefined) throw new Error('expected a Machine.entries result')
  return entries
}
