import type { Workflow } from '@systemfsoftware/effect-cell-types'
import type { Effect, Schema, Scope } from 'effect'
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
import { unchecked } from './internal/unchecked.js'
import { restore, runMain, runUntilFinal, spawn } from './Runner.js'
import type { RuntimeValue, UnknownInput } from './RuntimeValue.js'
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
declare const EntryChannels: unique symbol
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

export interface NotifySpec<Context, R> {
  readonly run: (context: Context) => Effect.Effect<void, never, R>
}

export interface OnSpec<Context, E, Dir, Err> {
  readonly decide: Workflow.Workflow<{ readonly event: E; readonly context: Context }, Dir, Err>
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
    readonly decide: Workflow.Workflow<Context, DirectiveFor<States>, RuntimeValue>
    readonly to?: never
  })

export interface ChannelSet {
  readonly r: UnknownInput
  readonly decisionErr: UnknownInput
  readonly onDecisionErr: UnknownInput
  readonly events: UnknownInput
}

export interface ChannelEntry<Context, States extends StateSchemas, Channels> {
  readonly [EntryChannels]?: () => Channels
  readonly [EntrySlot]?: {
    readonly context: Context
    readonly states: States
  }
}

export type Entry<
  Context,
  States extends StateSchemas,
  R,
  DecisionErr,
  OnDecisionErr,
  UsedEvents = never,
> =
  & KeyedResult<never, R, DecisionErr, OnDecisionErr>
  & ChannelEntry<Context, States, {
    readonly r: R
    readonly decisionErr: DecisionErr
    readonly onDecisionErr: OnDecisionErr
    readonly events: UsedEvents
  }>

export type MergedEntry<Context, States extends StateSchemas, Channels extends ChannelSet> = Entry<
  Context,
  States,
  Channels['r'],
  Channels['decisionErr'],
  Channels['onDecisionErr'],
  Channels['events']
>

export interface WireReturn<Context, States extends StateSchemas> {
  readonly [KeyedResultBrand]: { readonly state: () => never }
  readonly [EntrySlot]?: {
    readonly context: Context
    readonly states: States
  }
}

export type WireMap<
  States extends StateSchemas,
  Final extends readonly (keyof States & string)[],
> = {
  readonly [K in ActiveKeys<States, Final>]: () => WireReturn<StateContext<States, K>, States>
}

export type ExactKeys<W, Keys extends PropertyKey> = {
  readonly [K in Exclude<keyof W, Keys>]: never
}

type CallbackReturn<F> = F extends (...args: never[]) => infer Ret ? Ret : never

type EntryR<E> = E extends KeyedResult<infer _State extends string, infer R, infer _DecisionErr, infer _OnDecisionErr>
  ? R
  : never
type EntryDecisionErr<E> = E extends KeyedResult<infer _State extends string, infer _R, infer DE, infer _OnDecisionErr>
  ? DE
  : never
type EntryOnDecisionErr<E> = E extends KeyedResult<infer _State extends string, infer _R, infer _DecisionErr, infer ODE>
  ? ODE
  : never
type EntryEvents<E> = E extends { readonly [EntryChannels]?: () => { readonly events: infer Used } } ? Used : never
type EventTypes<Events extends StateSchemas> = {
  [K in keyof Events]: Schema.Schema.Type<Events[K]>
}
type EntryEventViolation<E, Events extends StateSchemas> = EntryEvents<E> extends infer Used
  ? [Used] extends [never] ? never
  : Used extends Record<string, RuntimeValue> ? Exclude<keyof Used, keyof Events> extends never ? false extends {
        [K in keyof Used]: [Used[K]] extends [EventTypes<Events>[K & keyof Events]] ? true : false
      }[keyof Used] ? {
          readonly __MACHINE_EVENT_PAYLOAD_DOES_NOT_MATCH_DEFINE_EVENTS__: never
        }
      : never
    : { readonly __MACHINE_EVENT_KEY_IS_NOT_DECLARED_IN_DEFINE_EVENTS__: never }
  : never
  : never
type WireEventViolation<W, Events extends StateSchemas> = {
  [K in keyof W]: EntryEventViolation<CallbackReturn<W[K]>, Events>
}[keyof W]
type ValidWireEvents<W, Events extends StateSchemas> = [WireEventViolation<W, Events>] extends [never] ? UnknownInput
  : WireEventViolation<W, Events>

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
  ) => Result.Result<RuntimeValue, RuntimeValue>
}

type HandlerReturn<H, K> = K extends keyof H ? CallbackReturn<H[K]> : never

export type FinalValue<H, States extends StateSchemas, Final extends readonly (keyof States & string)[]> = {
  [K in FinalKeys<States, Final>]: HandlerReturn<H, K> extends Result.Result<infer Out, infer _Err> ? Out : never
}[FinalKeys<States, Final>]

export type FinalError<H, States extends StateSchemas, Final extends readonly (keyof States & string)[]> = {
  [K in FinalKeys<States, Final>]: HandlerReturn<H, K> extends Result.Result<infer _Out, infer Err> ? Err : never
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
  >(
    spec:
      & {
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
      }
      & ([Scope.Scope] extends [RejectedR] ? {
          readonly __MACHINE_ON_REJECTED_MUST_NOT_REQUIRE_SCOPE__: 'remove Scope from onRejected requirements'
        }
        : UnknownInput),
  ) => DraftMachine<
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
      wiring: W & ValidWireEvents<W, Events>,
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
  }

  readonly read: {
    <Context, States extends StateSchemas, const Decode extends Schema.Top, Payload, TaskError, R, Err>(
      spec: {
        readonly run: (context: Context) => Effect.Effect<Payload, TaskError, R>
        readonly decode: Decode
        readonly decide: Workflow.Workflow<
          { readonly context: Context; readonly value: Schema.Schema.Type<Decode> },
          DirectiveFor<States>,
          Err
        >
        readonly onTaskError: (error: TaskError | Schema.SchemaError, context: Context) => DirectiveFor<States>
      },
    ): Entry<Context, States, R | Schema.Codec.DecodingServices<Decode>, Err, never>
    <Context, States extends StateSchemas, Payload, R, Err>(
      spec: {
        readonly run: (context: Context) => Effect.Effect<Payload, never, R>
        readonly decide: Workflow.Workflow<
          { readonly context: Context; readonly value: Payload },
          DirectiveFor<States>,
          Err
        >
        readonly decode?: never
        readonly onTaskError?: never
      },
    ): Entry<Context, States, R, Err, never>
    <Context, States extends StateSchemas, Payload, TaskError, R, Err>(
      spec: {
        readonly run: (context: Context) => Effect.Effect<Payload, TaskError, R>
        readonly decide: Workflow.Workflow<
          { readonly context: Context; readonly value: Payload },
          DirectiveFor<States>,
          Err
        >
        readonly decode?: never
        readonly onTaskError: (error: TaskError, context: Context) => DirectiveFor<States>
      },
    ): Entry<Context, States, R, Err, never>
  }

  readonly mutate: {
    <
      Context,
      States extends StateSchemas,
      Value,
      R,
    >(
      spec: {
        readonly idempotencyKey: (context: Context) => import('./IdempotencyKey.js').IdempotencyKey
        readonly run: (
          context: Context,
          idempotencyKey: import('./IdempotencyKey.js').IdempotencyKey,
        ) => Effect.Effect<Value, never, R>
        readonly onDone: (value: Value, context: Context) => DirectiveFor<States>
        readonly onTaskError?: never
      },
    ): Entry<Context, States, R, never, never>
    <
      Context,
      States extends StateSchemas,
      Value,
      E,
      R,
    >(
      spec: {
        readonly idempotencyKey: (context: Context) => import('./IdempotencyKey.js').IdempotencyKey
        readonly run: (
          context: Context,
          idempotencyKey: import('./IdempotencyKey.js').IdempotencyKey,
        ) => Effect.Effect<Value, E, R>
        readonly onDone: (value: Value, context: Context) => DirectiveFor<States>
        readonly onTaskError: (error: E, context: Context) => DirectiveFor<States>
      },
    ): Entry<Context, States, R, never, never>
  }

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
    const Key extends string,
  >(
    eventKey: Key,
    spec: OnSpec<Context, E, Dir, Err>,
  ) => Entry<Context, States, never, Err, Err, { readonly [K in Key]: E }>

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
    Spec extends { readonly decide: { readonly decide: (...args: never[]) => Result.Result<RuntimeValue, infer Err> } }
      ? Err
      : never,
    never
  >

  readonly entries: {
    <Context, States extends StateSchemas, A extends ChannelSet>(
      a: ChannelEntry<Context, States, A>,
    ): MergedEntry<Context, States, A>
    <Context, States extends StateSchemas, A extends ChannelSet, B extends ChannelSet>(
      a: ChannelEntry<Context, States, A>,
      b: ChannelEntry<Context, States, B>,
    ): MergedEntry<Context, States, A | B>
    <Context, States extends StateSchemas, A extends ChannelSet, B extends ChannelSet, C extends ChannelSet>(
      a: ChannelEntry<Context, States, A>,
      b: ChannelEntry<Context, States, B>,
      c: ChannelEntry<Context, States, C>,
    ): MergedEntry<Context, States, A | B | C>
    <
      Context,
      States extends StateSchemas,
      A extends ChannelSet,
      B extends ChannelSet,
      C extends ChannelSet,
      D extends ChannelSet,
    >(
      a: ChannelEntry<Context, States, A>,
      b: ChannelEntry<Context, States, B>,
      c: ChannelEntry<Context, States, C>,
      d: ChannelEntry<Context, States, D>,
    ): MergedEntry<Context, States, A | B | C | D>
    <
      Context,
      States extends StateSchemas,
      A extends ChannelSet,
      B extends ChannelSet,
      C extends ChannelSet,
      D extends ChannelSet,
      E extends ChannelSet,
    >(
      a: ChannelEntry<Context, States, A>,
      b: ChannelEntry<Context, States, B>,
      c: ChannelEntry<Context, States, C>,
      d: ChannelEntry<Context, States, D>,
      e: ChannelEntry<Context, States, E>,
    ): MergedEntry<Context, States, A | B | C | D | E>
    <
      Context,
      States extends StateSchemas,
      A extends ChannelSet,
      B extends ChannelSet,
      C extends ChannelSet,
      D extends ChannelSet,
      E extends ChannelSet,
      F extends ChannelSet,
    >(
      a: ChannelEntry<Context, States, A>,
      b: ChannelEntry<Context, States, B>,
      c: ChannelEntry<Context, States, C>,
      d: ChannelEntry<Context, States, D>,
      e: ChannelEntry<Context, States, E>,
      f: ChannelEntry<Context, States, F>,
    ): MergedEntry<Context, States, A | B | C | D | E | F>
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
  readonly context: (input: RuntimeValue) => RuntimeValue
  readonly onRejected: (event: LateRejectionEvent) => Effect.Effect<void, never, RuntimeValue>
}

const defineImpl = (spec: RuntimeDraftInput) => {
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
}
const define = unchecked<Machine['define']>(defineImpl)

const readImpl = (spec: RuntimeReadEntry) => {
  const entry: RuntimeReadEntry = {
    kind: 'read',
    run: spec.run,
    decide: spec.decide,
    decode: spec.decode,
    onTaskError: spec.onTaskError,
  }
  return keyedResult([entry])
}
const read = unchecked<Machine['read']>(readImpl)

const mutateImpl = (spec: RuntimeMutateEntry) => {
  const entry: RuntimeMutateEntry = {
    kind: 'mutate',
    idempotencyKey: spec.idempotencyKey,
    run: spec.run,
    onDone: spec.onDone,
    onTaskError: spec.onTaskError,
  }
  return keyedResult([entry])
}
const mutate = unchecked<Machine['mutate']>(mutateImpl)

const notifyImpl = (spec: RuntimeNotifyEntry) => {
  const entry: RuntimeNotifyEntry = {
    kind: 'notify',
    run: spec.run,
  }
  return keyedResult([entry])
}
const notify = unchecked<Machine['notify']>(notifyImpl)

const onImpl = (eventKey: string, spec: Omit<RuntimeOnEntry, 'kind' | 'eventKey'>) => {
  const entry: RuntimeOnEntry = {
    kind: 'on',
    eventKey,
    decide: spec.decide,
  }
  return keyedResult([entry])
}
const on = unchecked<Machine['on']>(onImpl)

const afterImpl = (spec: Omit<RuntimeAfterEntry, 'kind'>) => {
  const entry: RuntimeAfterEntry = {
    kind: 'after',
    name: spec.name,
    at: spec.at,
    to: spec.to,
    decide: spec.decide,
  }
  return keyedResult([entry])
}
const after = unchecked<Machine['after']>(afterImpl)

const entriesImpl = (...values: readonly RuntimeValue[]) => {
  const all: RuntimeEntry[] = []
  for (const value of values) {
    all.push(...entriesFrom(value))
  }
  return keyedResult(all)
}
const entries = unchecked<Machine['entries']>(entriesImpl)

const isObject = (value: RuntimeValue): value is object => typeof value === 'object' && value !== null

const requireObject = (value: RuntimeValue, message: string): object => {
  if (!isObject(value)) throw new Error(message)
  return value
}

const draftFor = (rawDraft: RuntimeValue): RuntimeDraft => {
  const draft = draftOf.get(requireObject(rawDraft, 'expected a DraftMachine from Machine.define'))
  if (draft === undefined) throw new Error('expected a DraftMachine from Machine.define')
  return draft
}

const activeKeysOf = (draft: RuntimeDraft): readonly string[] => {
  const finalKeys = new Set(draft.final)
  return Object.keys(draft.states).filter((key) => !finalKeys.has(key))
}

const callbackFor = (
  wiring: Record<string, () => RuntimeValue>,
  key: string,
): () => RuntimeValue => {
  const callback = wiring[key]
  if (typeof callback !== 'function') throw new Error(`Machine.wire is missing active state "${key}"`)
  return callback
}

const entriesByStateOf = (
  activeKeys: readonly string[],
  wiring: Record<string, () => RuntimeValue>,
): Record<string, readonly RuntimeEntry[]> => {
  const entriesByState: Record<string, readonly RuntimeEntry[]> = {}
  for (const key of activeKeys) {
    entriesByState[key] = entriesFrom(callbackFor(wiring, key)())
  }
  return entriesByState
}

const rejectKey = (activeKeys: readonly string[], key: string): void => {
  if (!activeKeys.includes(key)) throw new Error(`Machine.wire received unexpected state "${key}"`)
}

const rejectUnexpectedKeys = (activeKeys: readonly string[], wiring: Record<string, RuntimeValue>): void => {
  for (const key of Object.keys(wiring)) rejectKey(activeKeys, key)
}

const createWired = (rawDraft: RuntimeValue, wiring: Record<string, () => RuntimeValue>) => {
  const draft = draftFor(rawDraft)
  const activeKeys = activeKeysOf(draft)
  rejectUnexpectedKeys(activeKeys, wiring)
  const entriesByState = entriesByStateOf(activeKeys, wiring)
  const wired = unchecked<RuntimeWired>({ [WiredBrand]: {} })
  wiredOf.set(wired, { ...draft, entriesByState })
  return wired
}

const wireImpl = (rawDraft: RuntimeValue, wiring: Record<string, () => RuntimeValue>) => createWired(rawDraft, wiring)
const wire = unchecked<Machine['wire']>(wireImpl)

const wiredFor = (rawWired: RuntimeValue): RuntimeWired => {
  const wired = wiredOf.get(requireObject(rawWired, 'expected a WiredMachine from Machine.wire'))
  if (wired === undefined) throw new Error('expected a WiredMachine from Machine.wire')
  return wired
}

const createSealed = (
  rawWired: RuntimeValue,
  handlers: Record<string, (context: RuntimeValue) => Result.Result<RuntimeValue, RuntimeValue>>,
) => {
  const wired = wiredFor(rawWired)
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

const finalizeImpl = (
  rawWired: RuntimeValue,
  handlers: Record<string, (context: RuntimeValue) => Result.Result<RuntimeValue, RuntimeValue>>,
) => createSealed(rawWired, handlers)
const finalize = unchecked<Machine['finalize']>(finalizeImpl)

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

export const Machine: Machine = machineRuntime
