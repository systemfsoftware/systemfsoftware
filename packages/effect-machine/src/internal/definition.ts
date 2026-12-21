import type { Effect, Schema } from 'effect'
import type * as Result from 'effect/Result'
import type { LateRejectionEvent } from '../errors.js'
import type { TransitionDirective } from '../Transition.js'

export type AnyWorkflow = {
  readonly decide: (command: unknown) => Result.Result<unknown, unknown>
}

export type AnyDirective = Pick<TransitionDirective<string, unknown>, '_tag' | 'context'>

export interface RuntimeReadEntry {
  readonly kind: 'read'
  readonly name?: string
  readonly run: (context: unknown) => Effect.Effect<unknown, unknown, unknown>
  readonly decode?: Schema.Schema<unknown>
  readonly decide: AnyWorkflow
  readonly onTaskError?: (error: unknown, context: unknown) => AnyDirective
}

export interface RuntimeMutateEntry {
  readonly kind: 'mutate'
  readonly name?: string
  readonly idempotencyKey: (context: unknown) => string
  readonly run: (context: unknown) => Effect.Effect<unknown, unknown, unknown>
  readonly onDone: (value: unknown, context: unknown) => AnyDirective
  readonly onTaskError?: (error: unknown, context: unknown) => AnyDirective
}

export interface RuntimeNotifyEntry {
  readonly kind: 'notify'
  readonly name?: string
  readonly run: (context: unknown) => Effect.Effect<void, never, unknown>
}

export interface RuntimeOnEntry {
  readonly kind: 'on'
  readonly eventKey: string
  readonly decide: AnyWorkflow
}

export interface RuntimeAfterEntry {
  readonly kind: 'after'
  readonly name: string
  readonly at: (context: unknown) => number
  readonly to?: (context: unknown) => AnyDirective
  readonly decide?: AnyWorkflow
}

export type RuntimeEntry =
  | RuntimeReadEntry
  | RuntimeMutateEntry
  | RuntimeNotifyEntry
  | RuntimeOnEntry
  | RuntimeAfterEntry

export interface RuntimeDefinition {
  readonly id: string
  readonly version: number
  readonly input: Schema.Schema<unknown>
  readonly states: Record<string, Schema.Schema<unknown>>
  readonly initial: string
  readonly final: readonly string[]
  readonly events: Record<string, Schema.Schema<unknown>>
  readonly context: (input: unknown) => unknown
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, unknown>
  readonly entriesByState: Record<string, readonly RuntimeEntry[]>
  readonly terminalHandlers: Record<string, (context: unknown) => Result.Result<unknown, unknown>>
}

export interface RuntimeDraft {
  readonly id: string
  readonly version: number
  readonly input: Schema.Schema<unknown>
  readonly states: Record<string, Schema.Schema<unknown>>
  readonly initial: string
  readonly final: readonly string[]
  readonly events: Record<string, Schema.Schema<unknown>>
  readonly context: (input: unknown) => unknown
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, unknown>
}

export interface RuntimeWired extends RuntimeDraft {
  readonly entriesByState: Record<string, readonly RuntimeEntry[]>
}

export const entriesOfResult = new WeakMap<object, readonly RuntimeEntry[]>()
export const definitionOfSealed = new WeakMap<object, RuntimeDefinition>()
export const draftOf = new WeakMap<object, RuntimeDraft>()
export const wiredOf = new WeakMap<object, RuntimeWired>()

export const keyedResult = (entries: readonly RuntimeEntry[]): object => {
  const result = {}
  entriesOfResult.set(result, entries)
  return result
}

export const entriesFrom = (value: unknown): readonly RuntimeEntry[] => {
  if (typeof value !== 'object' || value === null) throw new Error('expected a Machine.entries result')
  const entries = entriesOfResult.get(value)
  if (entries === undefined) throw new Error('expected a Machine.entries result')
  return entries
}
