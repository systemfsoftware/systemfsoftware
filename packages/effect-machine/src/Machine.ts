import type { Effect, Schema } from 'effect'
import type * as Result from 'effect/Result'
import type { LateRejectionEvent } from './errors.js'
import {
  definitionOfSealed,
  draftOf,
  entriesFrom,
  keyedResult,
  type RuntimeAfterEntry,
  type RuntimeDefinition,
  type RuntimeDraft,
  type RuntimeEntry,
  type RuntimeMutateEntry,
  type RuntimeNotifyEntry,
  type RuntimeOnEntry,
  type RuntimeReadEntry,
  type RuntimeWired,
  wiredOf,
} from './internal/definition.js'
import { restore, runMain, runUntilFinal, spawn } from './Runner.js'
import type { TransitionDirective } from './Transition.js'

export type StateSchemas = Record<string, Schema.Top>

export type StateContext<States extends StateSchemas, Key extends keyof States & string> = Schema.Schema.Type<
  States[Key]
>

export type FinalKeys<
  States extends StateSchemas,
  Final extends readonly (keyof States & string)[],
> = Final[number] & keyof States & string

export type ActiveKeys<
  States extends StateSchemas,
  Final extends readonly (keyof States & string)[],
> = Exclude<keyof States & string, FinalKeys<States, Final>>

export type DirectiveFor<States extends StateSchemas> = {
  [K in keyof States & string]: TransitionDirective<K, StateContext<States, K>>
}[keyof States & string]

declare const KeyedResultBrand: unique symbol
declare const EntrySlot: unique symbol
const DraftBrand: unique symbol = Symbol('effect-machine/DraftBrand')
const WiredBrand: unique symbol = Symbol('effect-machine/WiredBrand')
const SealedBrand: unique symbol = Symbol('effect-machine/SealedBrand')

export interface KeyedResult<
  out State extends string,
  out R,
  out DecisionErr,
  out OnDecisionErr,
> {
  readonly [KeyedResultBrand]: {
    readonly state: () => State
    readonly r: () => R
    readonly decisionErr: () => DecisionErr
    readonly onDecisionErr: () => OnDecisionErr
  }
}

export interface DraftMachine<
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  RejectedR,
> {
  readonly id: Id
  readonly version: Version
  readonly input: Input
  readonly states: States
  readonly initial: Initial
  readonly final: Final
  readonly events: Events
  readonly [DraftBrand]: {
    readonly rejectedR: () => RejectedR
  }
}

export interface WiredMachine<
  Id extends string,
  Version extends number,
  Input extends Schema.Top,
  States extends StateSchemas,
  Initial extends keyof States & string,
  Final extends readonly (keyof States & string)[],
  Events extends StateSchemas,
  R,
  DecisionErr,
  OnDecisionErr,
> {
  readonly id: Id
  readonly version: Version
  readonly input: Input
  readonly states: States
  readonly initial: Initial
  readonly final: Final
  readonly events: Events
  readonly [WiredBrand]: {
    readonly r: () => R
    readonly decisionErr: () => DecisionErr
    readonly onDecisionErr: () => OnDecisionErr
  }
}

export interface SealedMachine<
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
> {
  readonly [SealedBrand]: {
    readonly machineId: Id
    readonly version: Version
    readonly input: Input
    readonly states: States
    readonly initial: Initial
    readonly final: Final
    readonly events: Events
    readonly r: (r: R) => R
    readonly out: () => Out
    readonly err: () => Err
    readonly onDecisionErr: () => OnDecisionErr
  }
}

export interface MutateSpec<
  Context,
  States extends StateSchemas,
  Value,
  E,
  R,
> {
  readonly idempotencyKey: (context: Context) => import('./IdempotencyKey.js').IdempotencyKey
  readonly run: (
    context: Context,
  ) => Effect.Effect<Value, E, R>
  readonly onDone: (
    value: Value,
    context: Context,
  ) => DirectiveFor<States>
  readonly onTaskError?: (error: E, context: Context) => DirectiveFor<States>
}

export interface NotifySpec<Context, R> {
  readonly run: (context: Context) => Effect.Effect<void, never, R>
}

export interface OnSpec<
  Context,
  E,
  Dir,
  Err,
> {
  readonly event: Schema.Schema<E>
  readonly decide: {
    readonly decide: (
      command: { readonly event: E; readonly context: Context },
    ) => Result.Result<Dir, Err>
  }
}

export interface AfterSpecBase<Context> {
  readonly name: string
  readonly at: (context: Context) => number
}

export type AfterSpec<Context, States extends StateSchemas> =
  | (AfterSpecBase<Context> & {
    readonly to: (context: Context) => DirectiveFor<States>
    readonly decide?: never
  })
  | (AfterSpecBase<Context> & {
    readonly decide: {
      readonly decide: (
        command: Context,
      ) => Result.Result<DirectiveFor<States>, unknown>
    }
    readonly to?: never
  })

export type Entry<
  Context,
  States extends StateSchemas,
  R,
  DecisionErr,
  OnDecisionErr,
> = KeyedResult<never, R, DecisionErr, OnDecisionErr> & {
  readonly [EntrySlot]?: {
    readonly context: Context
    readonly states: States
  }
}

export type WireReturn<
  Context,
  States extends StateSchemas,
> = KeyedResult<never, unknown, unknown, unknown> & {
  readonly [EntrySlot]?: {
    readonly context: Context
    readonly states: States
  }
}

export type WireMap<
  States extends StateSchemas,
  Final extends readonly (keyof States & string)[],
> = {
  readonly [K in ActiveKeys<States, Final>]: (
    context: StateContext<States, K>,
  ) => WireReturn<StateContext<States, K>, States>
}

export type ExactKeys<W, Keys extends PropertyKey> = {
  readonly [K in Exclude<keyof W, Keys>]: never
}

type CallbackReturn<F> = F extends (...args: never[]) => infer Ret ? Ret : never

type EntryR<E> = E extends KeyedResult<string, infer R, unknown, unknown> ? R : never
type EntryDecisionErr<E> = E extends KeyedResult<string, unknown, infer DE, unknown> ? DE : never
type EntryOnDecisionErr<E> = E extends KeyedResult<string, unknown, unknown, infer ODE> ? ODE : never

export type WireR<W> = {
  [K in keyof W]: EntryR<CallbackReturn<W[K]>>
}[keyof W]

export type WireDecisionErr<W> = {
  [K in keyof W]: EntryDecisionErr<CallbackReturn<W[K]>>
}[keyof W]

export type WireOnDecisionErr<W> = {
  [K in keyof W]: EntryOnDecisionErr<CallbackReturn<W[K]>>
}[keyof W]

export type FinalHandlerMap<
  States extends StateSchemas,
  Final extends readonly (keyof States & string)[],
> = {
  readonly [K in FinalKeys<States, Final>]: (
    context: StateContext<States, K>,
  ) => unknown
}

type HandlerReturn<H, K> = K extends keyof H ? CallbackReturn<H[K]> : never

export type FinalValue<H, States extends StateSchemas, Final extends readonly (keyof States & string)[]> = {
  [K in FinalKeys<States, Final>]: HandlerReturn<H, K> extends Result.Result<infer Out, unknown> ? Out : never
}[FinalKeys<States, Final>]

export type FinalError<H, States extends StateSchemas, Final extends readonly (keyof States & string)[]> = {
  [K in FinalKeys<States, Final>]: HandlerReturn<H, K> extends Result.Result<unknown, infer Err> ? Err : never
}[FinalKeys<States, Final>]

export interface Machine {
  readonly define: <
    const Id extends string,
    const Version extends number,
    const Input extends Schema.Top,
    const States extends StateSchemas,
    const Initial extends keyof States & string,
    const Final extends readonly [keyof States & string, ...(keyof States & string)[]],
    const Events extends StateSchemas,
    RejectedR = never,
  >(spec: {
    readonly id: Id
    readonly version: Version
    readonly input: Input
    readonly states: States
    readonly initial: Initial
    readonly final: Final
    readonly events: Events
    readonly context: (input: Schema.Schema.Type<Input>) => StateContext<States, Initial>
    readonly onRejected: (
      event: LateRejectionEvent,
    ) => Effect.Effect<void, never, RejectedR>
  }) => DraftMachine<
    Id,
    Version,
    Input,
    States,
    Initial,
    Final,
    Events,
    RejectedR
  >

  readonly wire: {
    <
      Id extends string,
      Version extends number,
      Input extends Schema.Top,
      States extends StateSchemas,
      Initial extends keyof States & string,
      Final extends readonly (keyof States & string)[],
      Events extends StateSchemas,
      RejectedR,
      const W extends
        & WireMap<States, Final>
        & {
          readonly [K in Exclude<keyof W, ActiveKeys<States, Final>>]: never
        },
    >(
      draft: DraftMachine<
        Id,
        Version,
        Input,
        States,
        Initial,
        Final,
        Events,
        RejectedR
      >,
      wiring: W,
    ): WiredMachine<
      Id,
      Version,
      Input,
      States,
      Initial,
      Final,
      Events,
      RejectedR | WireR<W>,
      WireDecisionErr<W>,
      WireOnDecisionErr<W>
    >
    <
      const W extends Record<string, (context: never) => WireReturn<never, StateSchemas>>,
    >(
      wiring: W,
    ): <
      Id extends string,
      Version extends number,
      Input extends Schema.Top,
      States extends StateSchemas,
      Initial extends keyof States & string,
      Final extends readonly (keyof States & string)[],
      Events extends StateSchemas,
      RejectedR,
    >(
      draft: DraftMachine<
        Id,
        Version,
        Input,
        States,
        Initial,
        Final,
        Events,
        RejectedR
      >,
    ) => WiredMachine<
      Id,
      Version,
      Input,
      States,
      Initial,
      Final,
      Events,
      RejectedR | WireR<W>,
      WireDecisionErr<W>,
      WireOnDecisionErr<W>
    >
  }

  readonly finalize: {
    <
      Id extends string,
      Version extends number,
      Input extends Schema.Top,
      States extends StateSchemas,
      Initial extends keyof States & string,
      Final extends readonly (keyof States & string)[],
      Events extends StateSchemas,
      R,
      DecisionErr,
      OnDecisionErr,
      const H extends FinalHandlerMap<States, Final>,
    >(
      wired: WiredMachine<
        Id,
        Version,
        Input,
        States,
        Initial,
        Final,
        Events,
        R,
        DecisionErr,
        OnDecisionErr
      >,
      handlers: H & ExactKeys<H, FinalKeys<States, Final>>,
    ): SealedMachine<
      Id,
      Version,
      Input,
      States,
      Initial,
      Final,
      Events,
      R,
      FinalValue<H, States, Final>,
      FinalError<H, States, Final> | DecisionErr,
      OnDecisionErr
    >
    <
      Id extends string,
      Version extends number,
      Input extends Schema.Top,
      States extends StateSchemas,
      Initial extends keyof States & string,
      Final extends readonly (keyof States & string)[],
      Events extends StateSchemas,
      R,
      DecisionErr,
      OnDecisionErr,
      const H extends FinalHandlerMap<States, Final>,
    >(
      handlers: H & ExactKeys<H, FinalKeys<States, Final>>,
    ): (
      wired: WiredMachine<
        Id,
        Version,
        Input,
        States,
        Initial,
        Final,
        Events,
        R,
        DecisionErr,
        OnDecisionErr
      >,
    ) => SealedMachine<
      Id,
      Version,
      Input,
      States,
      Initial,
      Final,
      Events,
      R,
      FinalValue<H, States, Final>,
      FinalError<H, States, Final> | DecisionErr,
      OnDecisionErr
    >
  }

  readonly read: {
    <
      Context,
      States extends StateSchemas,
      const Decode extends Schema.Schema<unknown>,
      Payload,
      TaskError,
      R,
      Err,
    >(
      spec: {
        readonly run: (context: Context) => Effect.Effect<Payload, TaskError, R>
        readonly decode: Decode
        readonly decide: {
          readonly decide: (
            command: {
              readonly context: Context
              readonly value: Schema.Schema.Type<Decode>
            },
          ) => Result.Result<DirectiveFor<States>, Err>
        }
        readonly onTaskError: (
          error: TaskError | Schema.SchemaError,
          context: Context,
        ) => DirectiveFor<States>
      },
    ): Entry<Context, States, R, Err, never>
    <
      Context,
      States extends StateSchemas,
      Payload,
      TaskError,
      R,
      Err,
    >(
      spec:
        & {
          readonly run: (context: Context) => Effect.Effect<Payload, TaskError, R>
          readonly decide: {
            readonly decide: (
              command: {
                readonly context: Context
                readonly value: Payload
              },
            ) => Result.Result<DirectiveFor<States>, Err>
          }
          readonly onTaskError?: (
            error: TaskError,
            context: Context,
          ) => DirectiveFor<States>
        }
        & (
          TaskError extends never ? {}
            : {
              readonly onTaskError: (error: TaskError, context: Context) => DirectiveFor<States>
            }
        ),
    ): Entry<Context, States, R, Err, never>
  }

  readonly mutate: <
    Context,
    States extends StateSchemas,
    Value,
    E,
    R,
  >(
    spec:
      & MutateSpec<Context, States, Value, E, R>
      & (
        E extends never ? {}
          : { readonly onTaskError: (error: E, context: Context) => DirectiveFor<States> }
      ),
  ) => Entry<Context, States, R, never, never>

  readonly notify: <
    Context,
    States extends StateSchemas,
    R,
  >(
    spec: NotifySpec<Context, R>,
  ) => Entry<Context, States, R, never, never>

  readonly on: <
    Context,
    States extends StateSchemas,
    E,
    Dir extends DirectiveFor<States>,
    Err,
  >(
    eventKey: string,
    spec: OnSpec<Context, E, Dir, Err>,
  ) => Entry<Context, States, never, Err, Err>

  readonly after: <
    Context,
    States extends StateSchemas,
    Spec extends AfterSpec<Context, States>,
  >(
    spec: Spec,
  ) => Entry<
    Context,
    States,
    never,
    Spec extends { readonly decide: { readonly decide: (...args: never[]) => Result.Result<unknown, infer Err> } } ? Err
      : never,
    never
  >

  readonly entries: {
    <
      Context,
      States extends StateSchemas,
      R1,
      DE1,
      ODE1,
    >(
      entry1: Entry<Context, States, R1, DE1, ODE1>,
    ): Entry<Context, States, R1, DE1, ODE1>
    <
      Context,
      States extends StateSchemas,
      R1,
      DE1,
      ODE1,
      R2,
      DE2,
      ODE2,
    >(
      entry1: Entry<Context, States, R1, DE1, ODE1>,
      entry2: Entry<Context, States, R2, DE2, ODE2>,
    ): Entry<Context, States, R1 | R2, DE1 | DE2, ODE1 | ODE2>
    <
      Context,
      States extends StateSchemas,
      R1,
      DE1,
      ODE1,
      R2,
      DE2,
      ODE2,
      R3,
      DE3,
      ODE3,
    >(
      entry1: Entry<Context, States, R1, DE1, ODE1>,
      entry2: Entry<Context, States, R2, DE2, ODE2>,
      entry3: Entry<Context, States, R3, DE3, ODE3>,
    ): Entry<Context, States, R1 | R2 | R3, DE1 | DE2 | DE3, ODE1 | ODE2 | ODE3>
    <
      Context,
      States extends StateSchemas,
      R1,
      DE1,
      ODE1,
      R2,
      DE2,
      ODE2,
      R3,
      DE3,
      ODE3,
      R4,
      DE4,
      ODE4,
    >(
      entry1: Entry<Context, States, R1, DE1, ODE1>,
      entry2: Entry<Context, States, R2, DE2, ODE2>,
      entry3: Entry<Context, States, R3, DE3, ODE3>,
      entry4: Entry<Context, States, R4, DE4, ODE4>,
    ): Entry<
      Context,
      States,
      R1 | R2 | R3 | R4,
      DE1 | DE2 | DE3 | DE4,
      ODE1 | ODE2 | ODE3 | ODE4
    >
  }

  readonly spawn: typeof spawn
  readonly restore: typeof restore
  readonly runUntilFinal: typeof runUntilFinal
  readonly runMain: typeof runMain
}

type RuntimeDraftInput = RuntimeDraft & {
  readonly id: string
  readonly version: number
  readonly input: Schema.Top
  readonly states: StateSchemas
  readonly initial: string
  readonly final: readonly string[]
  readonly events: StateSchemas
  readonly context: (input: unknown) => unknown
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, unknown>
}

const define = ((spec: RuntimeDraftInput) => {
  const draft = {
    id: spec.id,
    version: spec.version,
    input: spec.input,
    states: spec.states,
    initial: spec.initial,
    final: spec.final,
    events: spec.events,
    context: spec.context,
    onRejected: spec.onRejected,
    [DraftBrand]: { rejectedR: () => undefined },
  }
  draftOf.set(draft, {
    id: spec.id,
    version: spec.version,
    input: spec.input,
    states: spec.states,
    initial: spec.initial,
    final: spec.final,
    events: spec.events,
    context: spec.context,
    onRejected: spec.onRejected,
  })
  return draft
}) as Machine['define']

const read = ((spec: RuntimeReadEntry) => {
  const entry: RuntimeReadEntry = {
    kind: 'read',
    run: spec.run,
    decide: spec.decide,
    ...(spec.name === undefined ? {} : { name: spec.name }),
    ...(spec.decode === undefined ? {} : { decode: spec.decode }),
    ...(spec.onTaskError === undefined ? {} : { onTaskError: spec.onTaskError }),
  }
  return keyedResult([entry])
}) as unknown as Machine['read']

const mutate = ((spec: RuntimeMutateEntry) => {
  const entry: RuntimeMutateEntry = {
    kind: 'mutate',
    idempotencyKey: spec.idempotencyKey,
    run: spec.run,
    onDone: spec.onDone,
    ...(spec.name === undefined ? {} : { name: spec.name }),
    ...(spec.onTaskError === undefined ? {} : { onTaskError: spec.onTaskError }),
  }
  return keyedResult([entry])
}) as unknown as Machine['mutate']

const notify = ((spec: RuntimeNotifyEntry) => {
  const entry: RuntimeNotifyEntry = {
    kind: 'notify',
    run: spec.run,
    ...(spec.name === undefined ? {} : { name: spec.name }),
  }
  return keyedResult([entry])
}) as unknown as Machine['notify']

const on = ((eventKey: string, spec: Omit<RuntimeOnEntry, 'kind' | 'eventKey'>) => {
  const entry: RuntimeOnEntry = {
    kind: 'on',
    eventKey,
    decide: spec.decide,
  }
  return keyedResult([entry])
}) as unknown as Machine['on']

const after = ((spec: Omit<RuntimeAfterEntry, 'kind'>) => {
  const entry: RuntimeAfterEntry = {
    kind: 'after',
    name: spec.name,
    at: spec.at,
    ...(spec.to === undefined ? {} : { to: spec.to }),
    ...(spec.decide === undefined ? {} : { decide: spec.decide }),
  }
  return keyedResult([entry])
}) as unknown as Machine['after']

const entries = ((...values: readonly unknown[]) => {
  const all: RuntimeEntry[] = []
  for (const value of values) {
    all.push(...entriesFrom(value))
  }
  return keyedResult(all)
}) as unknown as Machine['entries']

const createWired = (rawDraft: unknown, wiring: Record<string, (context: unknown) => unknown>) => {
  if (typeof rawDraft !== 'object' || rawDraft === null) throw new Error('expected a DraftMachine from Machine.define')
  const draft = draftOf.get(rawDraft)
  if (draft === undefined) throw new Error('expected a DraftMachine from Machine.define')
  const finalKeys = new Set(draft.final)
  const activeKeys = Object.keys(draft.states).filter((key) => !finalKeys.has(key))
  const entriesByState: Record<string, readonly RuntimeEntry[]> = {}
  for (const key of activeKeys) {
    const callback = wiring[key]
    if (typeof callback !== 'function') throw new Error(`Machine.wire is missing active state "${key}"`)
    const result = callback(undefined)
    entriesByState[key] = entriesFrom(result)
  }
  for (const key of Object.keys(wiring)) {
    if (!activeKeys.includes(key)) throw new Error(`Machine.wire received unexpected state "${key}"`)
  }
  const wired = {
    ...draft,
    entriesByState,
    [WiredBrand]: {},
  } as unknown as RuntimeWired
  wiredOf.set(wired, { ...draft, entriesByState })
  return wired
}

const wire = ((...args: readonly unknown[]) => {
  if (args.length === 2) {
    return createWired(args[0], args[1] as Record<string, (context: unknown) => unknown>)
  }
  const wiring = args[0] as Record<string, (context: unknown) => unknown>
  return (rawDraft: unknown) => createWired(rawDraft, wiring)
}) as unknown as Machine['wire']

const createSealed = (
  rawWired: unknown,
  handlers: Record<string, (context: unknown) => Result.Result<unknown, unknown>>,
) => {
  if (typeof rawWired !== 'object' || rawWired === null) throw new Error('expected a WiredMachine from Machine.wire')
  const wired = wiredOf.get(rawWired)
  if (wired === undefined) throw new Error('expected a WiredMachine from Machine.wire')
  const definition: RuntimeDefinition = {
    id: wired.id,
    version: wired.version,
    input: wired.input,
    states: wired.states,
    initial: wired.initial,
    final: wired.final,
    events: wired.events,
    context: wired.context,
    onRejected: wired.onRejected,
    entriesByState: wired.entriesByState,
    terminalHandlers: handlers,
  }
  const sealed = {
    [SealedBrand]: {},
  }
  definitionOfSealed.set(sealed, definition)
  return sealed
}

const finalize = ((...args: readonly unknown[]) => {
  if (args.length === 2) {
    return createSealed(
      args[0],
      args[1] as Record<string, (context: unknown) => Result.Result<unknown, unknown>>,
    )
  }
  const handlers = args[0] as Record<string, (context: unknown) => Result.Result<unknown, unknown>>
  return (rawWired: unknown) => createSealed(rawWired, handlers)
}) as unknown as Machine['finalize']

const machineRuntime = {
  define,
  wire,
  finalize,
  read,
  mutate,
  notify,
  on,
  after,
  entries,
  spawn,
  restore,
  runUntilFinal,
  runMain,
}

export const Machine = machineRuntime as Machine
