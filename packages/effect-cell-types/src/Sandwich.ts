/// <reference types="vitest/importMeta" />
import * as Clock from 'effect/Clock'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import { dual, pipe } from 'effect/Function'
import * as Metric from 'effect/Metric'
import { Prototype } from 'effect/Pipeable'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import type { AnySpan, Span, SpanOptionsNoTrace } from 'effect/Tracer'
import { type Cell, CellTypeId } from './Cell.js'
import { CommandRejected } from './CommandRejected.schema.js'
import type {
  DecisionSchema,
  InstrumentationMap,
  InstrumentedCommandSchema,
  WorkflowBrand,
  WorkflowSchemas,
} from './Workflow.js'
import { InstrumentationBrand, WorkflowSchemasKey } from './Workflow.js'
export type { Cell } from './Cell.js'
export { CommandRejected } from './CommandRejected.schema.js'

/** An operation name that carries a unit suffix restates the unit the instrument already states. */
type UnitSuffix = `${string}_${'ms' | 'seconds' | 'bytes'}`

/** The name a named cell accepts: a static literal, with no unit suffix. */
export type ValidOperationName<N extends string> = string extends N
  ? 'operation name must be a static literal string, not a widened string'
  : N extends UnitSuffix ? 'operation name must not carry a unit suffix; the instrument declares its own unit'
  : N

/**
 * The duration buckets a named cell records into by default, in seconds. These are the
 * boundaries the OpenTelemetry semantic conventions suggest for a duration instrument, so a
 * cell that states nothing else lands on the buckets a collector already expects. A caller
 * whose operation lives at a different scale overrides them through
 * {@link NamedCellOptions.boundaries}.
 */
export const DEFAULT_DURATION_BOUNDARIES = [
  0.005,
  0.01,
  0.025,
  0.05,
  0.075,
  0.1,
  0.25,
  0.5,
  0.75,
  1,
  2.5,
  5,
  7.5,
  10,
] as const

export type NamedCellTracing = 'full' | 'metrics-only'

export interface NamedCellOptions {
  /** Duration histogram buckets; defaults to {@link DEFAULT_DURATION_BOUNDARIES}. */
  readonly boundaries?: ReadonlyArray<number>
  readonly tracing?: NamedCellTracing
}

const TransactionCapabilityTypeId: unique symbol = Symbol.for(
  '@systemfsoftware/effect-cell-types/TransactionCapability',
)

export interface TransactionCapability {
  readonly [TransactionCapabilityTypeId]: typeof TransactionCapabilityTypeId
}

export interface TransactionStore<out R = never> {
  readonly transact: <A, E>(
    use: (capability: TransactionCapability) => Effect.Effect<A, E, never>,
  ) => Effect.Effect<A, E, R>
}

export const makeTransactionStore = <R = never>(
  run: <A, E>(effect: Effect.Effect<A, E, never>) => Effect.Effect<A, E, R>,
): TransactionStore<R> => {
  const capability: TransactionCapability = { [TransactionCapabilityTypeId]: TransactionCapabilityTypeId }
  Object.freeze(capability)
  return { transact: (use) => run(use(capability)) }
}

class CurrentTransactionCapability extends Context.Service<CurrentTransactionCapability, TransactionCapability>()(
  '@systemfsoftware/effect-cell-types/Sandwich/CurrentTransactionCapability',
) {}

/**
 * The only label the runner puts on a duration metric. A caller-declared field stays on the
 * span; a metric label is a closed vocabulary, so the vocabulary is written here.
 */
type ResultClass = 'success' | 'failure' | 'infrastructure'

/** The phases a cell executes, in the order it executes them. */
export type Phases = readonly ['read', 'decode', 'decide', 'encode', 'write']

type Settle = (resultClass: ResultClass) => Effect.Effect<void>

/** The class-side declaration the runner reads: the field→attribute-key map a span may carry. */
type BrandHolder = { readonly [InstrumentationBrand]: InstrumentationMap }

const entriesOf = (map: InstrumentationMap): ReadonlyArray<readonly [string, string]> => Object.entries(map)

const isMapDeclaration = (value: unknown): value is InstrumentationMap => typeof value === 'object' && value !== null

const annotateFields = <C>(schema: InstrumentedCommandSchema, command: C): Effect.Effect<void> =>
  Effect.forEach(
    entriesOf(schema[InstrumentationBrand]),
    ([field, attribute]) => Effect.annotateCurrentSpan(attribute, Reflect.get(Object(command), field)),
    { discard: true },
  )

const tagOf = <T>(value: T): string => String(Reflect.get(Object(value), '_tag'))

type SpanAttribute = NonNullable<SpanOptionsNoTrace['attributes']>[string]

const tagIfPresent = <T>(value: T): string | undefined => {
  const tag: SpanAttribute = Reflect.get(Object(value), '_tag')
  return typeof tag === 'string' ? tag : undefined
}

const declaredFields = <C>(schema: InstrumentedCommandSchema, command: C): Record<string, SpanAttribute> =>
  Object.fromEntries(
    entriesOf(schema[InstrumentationBrand]).map(([field]) => [field, Reflect.get(Object(command), field)] as const),
  )

const taggedMember = <C>(command: C, field: string): ReadonlyArray<readonly [string, string]> => {
  const tag = tagIfPresent(Reflect.get(Object(command), field))
  return tag === undefined ? [] : [[field, tag] as const]
}

const memberTags = <C>(command: C, fields: Schema.Struct.Fields): Record<string, string> =>
  Object.fromEntries(
    Object.keys(fields)
      .filter((field) => field !== '_tag')
      .flatMap((field) => taggedMember(command, field)),
  )

const outcomeTag = <D, E>(outcome: Result.Result<D, E>): string =>
  Result.match(outcome, { onSuccess: tagOf, onFailure: tagOf })

const annotateCellIdentity = (
  name: string,
  stacktrace: string,
  decideStacktrace: string | undefined,
): Effect.Effect<void> =>
  Effect.gen(function*() {
    yield* Effect.annotateCurrentSpan('cell.name', name)
    yield* Effect.annotateCurrentSpan('cell.stacktrace', stacktrace)
    yield* decideStacktrace === undefined
      ? Effect.void
      : Effect.annotateCurrentSpan('cell.decide_stacktrace', decideStacktrace)
  })

const annotateCommand = <C>(schema: InstrumentedCommandSchema, decoded: C): Effect.Effect<void> =>
  Effect.gen(function*() {
    const commandTag = tagIfPresent(decoded)
    yield* commandTag === undefined ? Effect.void : Effect.annotateCurrentSpan('cell.command_tag', commandTag)
    yield* Effect.annotateCurrentSpan('cell.member_tags', memberTags(decoded, schema.fields))
    yield* Effect.annotateCurrentSpan('cell.declared', declaredFields(schema, decoded))
  })

const annotateCellOutcome = <D, E>(outcome: Result.Result<D, E>): Effect.Effect<void> =>
  Effect.annotateCurrentSpan('cell.outcome', outcomeTag(outcome))

const holdsBrand = (holder: unknown): holder is BrandHolder =>
  isMapDeclaration(Reflect.get(Object(holder), InstrumentationBrand))

const hasHeldBrand = (value: unknown): value is { constructor: BrandHolder } =>
  holdsBrand(Reflect.get(Object(value), 'constructor'))

const heldMap = <T>(value: T): InstrumentationMap => hasHeldBrand(value) ? value.constructor[InstrumentationBrand] : {}

const annotateHeld = <T>(value: T): Effect.Effect<void> =>
  Effect.forEach(
    entriesOf(heldMap(value)),
    ([field, attribute]) => Effect.annotateCurrentSpan(attribute, Reflect.get(Object(value), field)),
    { discard: true },
  )

const annotateTagged = <T>(label: string, value: T): Effect.Effect<void> =>
  Effect.gen(function*() {
    yield* Effect.annotateCurrentSpan(label, tagOf(value))
    yield* annotateHeld(value)
  })

const annotateOutcome = <D, E>(name: string, outcome: Result.Result<D, E>): Effect.Effect<void> =>
  Result.match(outcome, {
    onSuccess: (decision) => annotateTagged(`app.${name}.decision`, decision),
    onFailure: (refusal) => annotateTagged(`app.${name}.failure`, refusal),
  })

const okOrRefusal = <D, E>(outcome: Result.Result<D, E>): ResultClass =>
  Result.isSuccess(outcome) ? 'success' : 'failure'

/** A shell failure is infrastructure even after a refusal; the refusal label is kept only when the run completes. */
const recordedClass = (isSuccess: boolean, settled: ResultClass): ResultClass => isSuccess ? settled : 'infrastructure'

const recordDuration = (
  histogram: Metric.Metric<number, Metric.HistogramState>,
  startNanos: bigint,
  resultClass: ResultClass,
): Effect.Effect<void> =>
  Effect.gen(function*() {
    const endNanos = yield* Clock.monotonicTimeNanos
    const seconds = Number(endNanos - startNanos) / 1_000_000_000
    yield* Metric.update(Metric.withAttributes(histogram, { result_class: resultClass }), seconds)
  })

const withCellSpan = <A, E, R>(
  tracing: NamedCellTracing,
  name: string,
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> => tracing === 'metrics-only' ? effect : Effect.withSpan(effect, name)

const annotateCell = (tracing: NamedCellTracing, effect: Effect.Effect<void>): Effect.Effect<void> =>
  tracing === 'metrics-only' ? Effect.void : effect

/** Runs the shell inside the parent span, records duration on every exit, and closes the span. */
const monitoredRun = <A, E, R>(
  name: string,
  stacktrace: string,
  decideStacktrace: string | undefined,
  tracing: NamedCellTracing,
  histogram: Metric.Metric<number, Metric.HistogramState>,
  core: (settle: Settle) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> =>
  Effect.gen(function*() {
    const settled = yield* Ref.make<ResultClass>('infrastructure')
    const startNanos = yield* Clock.monotonicTimeNanos
    const timed = Effect.onExit(core((resultClass) => Ref.set(settled, resultClass)), (exit) =>
      Effect.gen(function*() {
        const resultClass = yield* Ref.get(settled)
        yield* recordDuration(histogram, startNanos, recordedClass(Exit.isSuccess(exit), resultClass))
      }))
    return yield* withCellSpan(
      tracing,
      name,
      Effect.andThen(annotateCell(tracing, annotateCellIdentity(name, stacktrace, decideStacktrace)), timed),
    )
  })

const boundariesOf = (options: NamedCellOptions | undefined): ReadonlyArray<number> | undefined => options?.boundaries

const boundariesFor = (options: NamedCellOptions | undefined): ReadonlyArray<number> =>
  boundariesOf(options) ?? DEFAULT_DURATION_BOUNDARIES

const tracingOptionOf = (options: NamedCellOptions | undefined): NamedCellTracing | undefined => options?.tracing

const tracingOf = (options: NamedCellOptions | undefined): NamedCellTracing => tracingOptionOf(options) ?? 'full'

const histogramFor = (
  name: string,
  options: NamedCellOptions | undefined,
): Metric.Metric<number, Metric.HistogramState> =>
  Metric.histogram(`app.${name}.duration`, { boundaries: boundariesFor(options) })

/** The encoded variants a decision carries: the element variants of an event list, or the variants themselves. */
type DecisionElements<Decision extends DecisionSchema> = Decision['Encoded'] extends ReadonlyArray<infer Element>
  ? Element
  : Decision['Encoded']

type DecisionIsList<Decision extends DecisionSchema> = Decision['Encoded'] extends ReadonlyArray<infer _Element> ? true
  : false

/** An exclusive decision answers with the handler result; an event list answers with one result per event. */
type CellResponse<Decision extends DecisionSchema, A> = DecisionIsList<Decision> extends true ? ReadonlyArray<A>
  : A

/** Every encoded variant a write must answer: decision variants, error variants, and the rejection envelope. */
type EncodedVariants<Decision extends DecisionSchema, Error extends DecisionSchema> =
  | DecisionElements<Decision>
  | Error['Encoded']
  | CommandRejected

/** The `_tag`s a variant union carries, read off a record carrier so no tag member is written by hand. */
type TagsOf<Variants> = Variants extends Record<'_tag', infer Tag extends PropertyKey> ? Tag : never

/** The variant of a union whose `_tag` is the given tag. */
type VariantFor<Variants, Tag extends PropertyKey> = Extract<Variants, Record<'_tag', Tag>>

/**
 * The handlers a write must carry, keyed by every encoded decision tag, every encoded error
 * tag, and `CommandRejected`. Each handler receives its encoded value and the encoded command
 * `read` returned.
 */
export type Handlers<
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
  Raw,
  A,
  WE,
  WR,
> = {
  readonly [Tag in TagsOf<EncodedVariants<Decision, Error>>]: (
    value: VariantFor<EncodedVariants<Decision, Error>, Tag>,
    command: Raw,
    capability: TransactionCapability,
  ) => Effect.Effect<A, WE, WR>
}

export type HandlerRecord<
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
  Raw,
  Out = unknown,
> = Handlers<Decision, Error, Raw, Out, Out, Out>

export interface HandlerForNoVariant {
  readonly __CELL_HANDLER_NAMES_NO_VARIANT__:
    'this handler key names no decision, error, or CommandRejected tag the write can receive'
}

/**
 * The keys of a handler record that answer no variant. A handler for a tag that can never
 * arrive is dead code that reads like a live branch, so each such key is refused by name.
 */
export type ExcessHandlers<H, Decision extends DecisionSchema, Error extends DecisionSchema> = {
  readonly [Key in Exclude<keyof H, TagsOf<EncodedVariants<Decision, Error>>>]: HandlerForNoVariant
}

/** Every handler's returned effect, unioned across the record. */
type HandlerOutput<H> = {
  readonly [Tag in keyof H]: H[Tag] extends (value: never, command: never) => infer Out ? Out : never
}[keyof H]

/** The cell a handler record writes: each channel is the union of what the handlers return. */
export type WrittenFrom<I, RE, RR, Decision extends DecisionSchema, H> = WrittenCell<
  I,
  RE,
  RR,
  Decision,
  Effect.Success<HandlerOutput<H>>,
  Effect.Error<HandlerOutput<H>>,
  Effect.Services<HandlerOutput<H>>
>

export interface ReadNotEncoded {
  readonly __CELL_READ_MUST_YIELD_THE_COMMAND_ENCODED__:
    'read must return the command schema\u2019s Encoded form; the library decodes it before decide runs'
}

interface LegacyDecidedChain<
  I,
  Raw,
  RE,
  RR,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
> {
  readonly 'sentence: must write after decide': true
  write<H extends HandlerRecord<Decision, Error, Raw>>(
    handlers: H & ExcessHandlers<H, Decision, Error>,
  ): WrittenFrom<I, RE, RR, Decision, H>
}

export type WrittenCell<
  I,
  RE,
  RR,
  Decision extends DecisionSchema,
  A,
  WE,
  WR,
> = Cell<I, CellResponse<Decision, A>, RE | WE, RR | WR> & { readonly phases: Phases }

interface LegacyReadChain<I, Raw, RE, RR> {
  readonly 'sentence: must decide after read': true
  decide<
    Command extends InstrumentedCommandSchema,
    Decision extends DecisionSchema,
    Error extends DecisionSchema,
  >(
    workflow:
      & WorkflowBrand<Command, Decision, Error>
      & ((command: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>),
  ): [Raw] extends [Command['Encoded']] ? LegacyDecidedChain<I, Raw, RE, RR, Decision, Error> : ReadNotEncoded
}

type CellKind = 'named' | 'writer'
const CellStateTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/CellState')

export interface CellStart<K extends CellKind, R = never, TX extends boolean = false> {
  readonly stage: 'start'
  readonly kind: K
  readonly name: string
  readonly options: NamedCellOptions | undefined
  readonly store: TX extends true ? TransactionStore<R> : undefined
  readonly [CellStateTypeId]?: readonly ['start', K, R, TX]
}

export interface ReadChain<I, Raw, RE, RR, RS = never, TX extends boolean = false> {
  readonly stage: 'read'
  readonly kind: 'named'
  readonly [CellStateTypeId]?: readonly ['read', I, Raw, RE, RR, RS, TX]
}

export interface WriterReadChain<I, Raw, RE, RR, RS = never, TX extends boolean = false> {
  readonly stage: 'read'
  readonly kind: 'writer'
  readonly [CellStateTypeId]?: readonly ['read', I, Raw, RE, RR, RS, TX]
}

export interface DecidedChain<
  I,
  Raw,
  RE,
  RR,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
  RS = never,
  TX extends boolean = false,
  H = never,
> {
  readonly stage: 'decided'
  readonly kind: 'named'
  readonly [CellStateTypeId]?: readonly ['decided', I, Raw, RE, RR, Decision, Error, RS, TX, H]
}

export interface WriterDecodedChain<
  I,
  Raw,
  RE,
  RR,
  Command extends InstrumentedCommandSchema,
  RS = never,
  TX extends boolean = false,
  H = never,
> {
  readonly stage: 'decoded'
  readonly kind: 'writer'
  readonly [CellStateTypeId]?: readonly ['decoded', I, Raw, RE, RR, Command, RS, TX, H]
}

export interface InvalidReadCommand {
  readonly __CELL_HANDLER_COMMAND_DOES_NOT_MATCH_READ__: 'a write handler must accept the value returned by read'
}

export interface TransactionProviderRequirement {
  readonly __CELL_TRANSACTION_MUST_NOT_REQUIRE_A_PROVIDER__:
    'a transactional read or write must use the store capability; move provider calls outside the command'
}

type Top<A = unknown> = A

type NoProvider<TX extends boolean, R> = TX extends true ? [R] extends [never] ? Top : TransactionProviderRequirement
  : Top

type ReadResult<K extends CellKind, I, Raw, RE, RR, RS, TX extends boolean> = K extends 'named'
  ? ReadChain<I, Raw, RE, RR, RS, TX>
  : WriterReadChain<I, Raw, RE, RR, RS, TX>

export const transaction =
  <R>(store: TransactionStore<R>) => (self: CellStart<'named', never, false>): CellStart<'named', R, true> => {
    const next = { ...self, kind: 'named', store }
    assertShape<CellStart<'named', R, true>>(next)
    return next
  }

export const read = <I, Raw, RE, RR>(
  read: (command: I, capability: TransactionCapability) => Effect.Effect<Raw, RE, RR>,
) =>
<K extends CellKind, RS, TX extends boolean>(
  self: CellStart<K, RS, TX> & NoProvider<TX, RR>,
): ReadResult<K, I, Raw, RE, RR, RS, TX> => {
  const next = { ...self, stage: 'read', read }
  assertShape<ReadResult<K, I, Raw, RE, RR, RS, TX>>(next)
  return next
}

type DecideSelf<I, Raw, RE, RR, RS, TX extends boolean, H> =
  & ReadChain<I, Raw, RE, RR, RS, TX>
  & RawCompatibility<Raw, HandlerCommands<H>>
  & NoProvider<TX, Effect.Services<HandlerOutput<H>>>

type DecideResult<
  I,
  Raw,
  RE,
  RR,
  Command extends InstrumentedCommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
  RS,
  TX extends boolean,
  H,
> = [Raw] extends [Command['Encoded']] ? DecidedChain<I, Raw, RE, RR, Decision, Error, RS, TX, H> : ReadNotEncoded

type DecideWorkflow<
  Command extends InstrumentedCommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
> =
  & WorkflowBrand<Command, Decision, Error>
  & ((command: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>)

const decideImpl = <
  Command extends InstrumentedCommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
  H,
>(
  workflow: DecideWorkflow<Command, Decision, Error>,
  handlers: H & ValidHandlers<H, Decision, Error, never>,
) =>
<I, Raw, RE, RR, RS, TX extends boolean>(
  self: DecideSelf<I, Raw, RE, RR, RS, TX, H>,
): DecideResult<I, Raw, RE, RR, Command, Decision, Error, RS, TX, H> => {
  const next = { ...self, stage: 'decided', workflow, handlers }
  assertShape<DecideResult<I, Raw, RE, RR, Command, Decision, Error, RS, TX, H>>(next)
  return next
}

type Decide = {
  <Command extends InstrumentedCommandSchema, Decision extends DecisionSchema, Error extends DecisionSchema, H>(
    workflow: DecideWorkflow<Command, Decision, Error>,
    handlers: H & ValidHandlers<H, Decision, Error, never>,
  ): <I, Raw, RE, RR, RS, TX extends boolean>(
    self: DecideSelf<I, Raw, RE, RR, RS, TX, H>,
  ) => DecideResult<I, Raw, RE, RR, Command, Decision, Error, RS, TX, H>
  <
    I,
    Raw,
    RE,
    RR,
    RS,
    TX extends boolean,
    Command extends InstrumentedCommandSchema,
    Decision extends DecisionSchema,
    Error extends DecisionSchema,
    H,
  >(
    self: DecideSelf<I, Raw, RE, RR, RS, TX, H>,
    workflow: DecideWorkflow<Command, Decision, Error>,
    handlers: H & ValidHandlers<H, Decision, Error, never>,
  ): DecideResult<I, Raw, RE, RR, Command, Decision, Error, RS, TX, H>
}

type AnyDecideWorkflow = DecideWorkflow<InstrumentedCommandSchema, DecisionSchema, DecisionSchema>
type AnyDecideHandlers = HandlerRecord<DecisionSchema, DecisionSchema, never>
type AnyDecideSelf = DecideSelf<Top, Top, Top, Top, Top, boolean, AnyDecideHandlers>

const decideDual = dual(3, (
  self: AnyDecideSelf,
  workflow: AnyDecideWorkflow,
  handlers: AnyDecideHandlers,
): Top => decideImpl(workflow, handlers)(self))
assertShape<Decide>(decideDual)
export const decide: Decide = decideDual

type DecodeSelf<I, Raw, RE, RR, RS, TX extends boolean, H> =
  & WriterReadChain<I, Raw, RE, RR, RS, TX>
  & RawCompatibility<Raw, HandlerCommands<H>>
  & NoProvider<TX, Effect.Services<HandlerOutput<H>>>

type DecodeResult<I, Raw, RE, RR, Command extends InstrumentedCommandSchema, RS, TX extends boolean, H> = [Raw] extends
  [Command['Encoded']] ? WriterDecodedChain<I, Raw, RE, RR, Command, RS, TX, H> : ReadNotEncoded

const decodeImpl = <Command extends InstrumentedCommandSchema, H>(
  command: Command,
  handlers: H & ValidWriterHandlers<H, Command, never>,
) =>
<I, Raw, RE, RR, RS, TX extends boolean>(
  self: DecodeSelf<I, Raw, RE, RR, RS, TX, H>,
): DecodeResult<I, Raw, RE, RR, Command, RS, TX, H> => {
  const next = { ...self, stage: 'decoded', command, handlers }
  assertShape<DecodeResult<I, Raw, RE, RR, Command, RS, TX, H>>(next)
  return next
}

type Decode = {
  <Command extends InstrumentedCommandSchema, H>(
    command: Command,
    handlers: H & ValidWriterHandlers<H, Command, never>,
  ): <I, Raw, RE, RR, RS, TX extends boolean>(
    self: DecodeSelf<I, Raw, RE, RR, RS, TX, H>,
  ) => DecodeResult<I, Raw, RE, RR, Command, RS, TX, H>
  <I, Raw, RE, RR, RS, TX extends boolean, Command extends InstrumentedCommandSchema, H>(
    self: DecodeSelf<I, Raw, RE, RR, RS, TX, H>,
    command: Command,
    handlers: H & ValidWriterHandlers<H, Command, never>,
  ): DecodeResult<I, Raw, RE, RR, Command, RS, TX, H>
}

type AnyDecodeHandlers = WriterHandlerRecord<InstrumentedCommandSchema, Top>
type AnyDecodeSelf = DecodeSelf<Top, Top, Top, Top, Top, boolean, AnyDecodeHandlers>

const decodeDual = dual(3, (
  self: AnyDecodeSelf,
  command: InstrumentedCommandSchema,
  handlers: AnyDecodeHandlers,
): Top => decodeImpl(command, handlers)(self))
assertShape<Decode>(decodeDual)
export const decode: Decode = decodeDual

type HandlerAt<Raw, Value, A, WE, WR> = (value: Value, command: Raw) => Effect.Effect<A, WE, WR>

function assertShape<T>(_value: unknown): asserts _value is T {}

function assertHandlerRecord<Raw, Value, A, WE, WR>(
  _handlers: object,
): asserts _handlers is Readonly<Record<string, HandlerAt<Raw, Value, A, WE, WR>>> {}

const handlerFor = <Raw, Value, A, WE, WR>(handlers: object, tag: string): HandlerAt<Raw, Value, A, WE, WR> => {
  assertHandlerRecord<Raw, Value, A, WE, WR>(handlers)
  const handler: HandlerAt<Raw, Value, A, WE, WR> | undefined = handlers[tag]
  assertShape<HandlerAt<Raw, Value, A, WE, WR>>(handler)
  return handler
}

const dispatchOne = <Raw, Value, A, WE, WR>(
  handlers: object,
  value: Value,
  raw: Raw,
): Effect.Effect<A, WE, WR> => {
  const handler = handlerFor<Raw, Value, A, WE, WR>(handlers, tagOf(value))
  return handler(value, raw)
}

const dispatchAll = <Raw, Value, A, WE, WR>(
  handlers: object,
  values: ReadonlyArray<Value>,
  raw: Raw,
): Effect.Effect<ReadonlyArray<A>, WE, WR> =>
  Effect.forEach(values, (value) => dispatchOne<Raw, Value, A, WE, WR>(handlers, value, raw))

const isEventList = <Value>(candidate: Value | ReadonlyArray<Value>): candidate is ReadonlyArray<Value> =>
  Array.isArray(candidate)

const dispatchEncoded = <Raw, Value, A, WE, WR>(
  handlers: object,
  encoded: Value | ReadonlyArray<Value>,
  raw: Raw,
): Effect.Effect<A | ReadonlyArray<A>, WE, WR> =>
  isEventList(encoded)
    ? dispatchAll<Raw, Value, A, WE, WR>(handlers, encoded, raw)
    : dispatchOne<Raw, Value, A, WE, WR>(handlers, encoded, raw)

const writeValue = <Raw, Value, A, WE, WR>(
  tracing: NamedCellTracing,
  name: string,
  handlers: object,
  value: Value | ReadonlyArray<Value>,
  raw: Raw,
): Effect.Effect<A | ReadonlyArray<A>, WE, WR> =>
  withCellSpan(tracing, `${name}.write`, dispatchEncoded<Raw, Value, A, WE, WR>(handlers, value, raw))

const rejectedRun = <Raw, A, WE, WR>(
  tracing: NamedCellTracing,
  name: string,
  handlers: object,
  raw: Raw,
  issue: string,
  settle: Settle,
): Effect.Effect<A | ReadonlyArray<A>, WE, WR> =>
  Effect.gen(function*() {
    yield* settle('failure')
    yield* annotateCell(tracing, Effect.annotateCurrentSpan('cell.outcome', 'CommandRejected'))
    return yield* writeValue<Raw, CommandRejected, A, WE, WR>(
      tracing,
      name,
      handlers,
      CommandRejected.make({ issue }),
      raw,
    )
  })

const encodeValue = <S extends Schema.Constraint & { readonly EncodingServices: never }>(
  schema: S,
  value: S['Type'],
): S['Encoded'] => Result.getOrThrow(Schema.encodeResult(schema)(value))

const outcomeRun = <
  Raw,
  A,
  WE,
  WR,
  Command extends InstrumentedCommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
>(
  tracing: NamedCellTracing,
  name: string,
  schemas: WorkflowSchemas<Command, Decision, Error>,
  workflow: (decoded: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>,
  handlers: object,
  decoded: Command['Type'],
  raw: Raw,
  settle: Settle,
): Effect.Effect<A | ReadonlyArray<A>, WE, WR> =>
  Effect.gen(function*() {
    yield* annotateCell(tracing, annotateFields(schemas.command, decoded))
    yield* annotateCell(tracing, annotateCommand(schemas.command, decoded))
    const outcome = workflow(decoded)
    yield* annotateCell(tracing, annotateOutcome(name, outcome))
    yield* annotateCell(tracing, annotateCellOutcome(outcome))
    yield* settle(okOrRefusal(outcome))
    return yield* Result.match(outcome, {
      onFailure: (refusal) =>
        writeValue<Raw, Error['Encoded'], A, WE, WR>(
          tracing,
          name,
          handlers,
          encodeValue(schemas.error, refusal),
          raw,
        ),
      onSuccess: (decision) =>
        writeValue<Raw, Decision['Encoded'], A, WE, WR>(
          tracing,
          name,
          handlers,
          encodeValue(schemas.decision, decision),
          raw,
        ),
    })
  })

const runOnce = <
  Raw,
  A,
  WE,
  WR,
  Command extends InstrumentedCommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
>(
  tracing: NamedCellTracing,
  name: string,
  schemas: WorkflowSchemas<Command, Decision, Error>,
  workflow: (decoded: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>,
  handlers: object,
  raw: Raw,
  settle: Settle,
): Effect.Effect<A | ReadonlyArray<A>, WE, WR> =>
  Result.match(Schema.decodeUnknownResult(schemas.command)(raw), {
    onFailure: (issue) => rejectedRun<Raw, A, WE, WR>(tracing, name, handlers, raw, issue.message, settle),
    onSuccess: (decoded) =>
      outcomeRun<Raw, A, WE, WR, Command, Decision, Error>(
        tracing,
        name,
        schemas,
        workflow,
        handlers,
        decoded,
        raw,
        settle,
      ),
  })

/**
 * Starts a sandwich at a static operation name. The name is the parent span's name and the
 * stem of the duration metric's name; the shell boundaries it opens are the only places a
 * span is created, so an operational cell emits its trace because it was constructed.
 *
 * Compose with `pipe(named(name, options?), read(read), decide(workflow, handlers), write)`: `read` gathers
 * the command's `Encoded` form, the library decodes it with the workflow's command schema,
 * `decide` rules, the library encodes the decision or error with its schema, and `write`
 * answers through a handler record the compiler holds exhaustive.
 */
const namedImpl = (
  name: string,
  options?: NamedCellOptions,
): <I, Raw, RE, RR>(read: (command: I) => Effect.Effect<Raw, RE, RR>) => LegacyReadChain<I, Raw, RE, RR> => {
  const histogram = histogramFor(name, options)
  const tracing = tracingOf(options)

  return <I, Raw, RE, RR>(read: (command: I) => Effect.Effect<Raw, RE, RR>): LegacyReadChain<I, Raw, RE, RR> => {
    const stacktrace = String(new Error().stack)
    const decide = <
      Command extends InstrumentedCommandSchema,
      Decision extends DecisionSchema,
      Error extends DecisionSchema,
    >(
      workflow:
        & WorkflowBrand<Command, Decision, Error>
        & ((command: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>),
    ): [Raw] extends [Command['Encoded']] ? LegacyDecidedChain<I, Raw, RE, RR, Decision, Error> : ReadNotEncoded => {
      const schemas: WorkflowSchemas<Command, Decision, Error> = workflow[WorkflowSchemasKey]
      const write = <H extends HandlerRecord<Decision, Error, Raw>>(
        handlers: H & ExcessHandlers<H, Decision, Error>,
      ): WrittenFrom<I, RE, RR, Decision, H> => {
        type A = Effect.Success<HandlerOutput<H>>
        type WE = Effect.Error<HandlerOutput<H>>
        type WR = Effect.Services<HandlerOutput<H>>
        const run = (input: I): Effect.Effect<CellResponse<Decision, A>, RE | WE, RR | WR> =>
          monitoredRun(
            name,
            stacktrace,
            schemas.decideStacktrace,
            tracing,
            histogram,
            (settle) =>
              Effect.gen(function*() {
                const raw = yield* withCellSpan(tracing, `${name}.read`, read(input))
                const settled = yield* runOnce<Raw, A, WE, WR, Command, Decision, Error>(
                  tracing,
                  name,
                  schemas,
                  workflow,
                  handlers,
                  raw,
                  settle,
                )
                assertShape<CellResponse<Decision, A>>(settled)
                return settled
              }),
          )
        const cell = {
          [CellTypeId]: CellTypeId,
          run,
          phases: Object.freeze(['read', 'decode', 'decide', 'encode', 'write'] as const),
          ...Prototype,
        }
        assertShape<WrittenCell<I, RE, RR, Decision, A, WE, WR>>(cell)
        return cell
      }
      const chain = { 'sentence: must decide after read': true as const, write }
      type Chain = [Raw] extends [Command['Encoded']] ? LegacyDecidedChain<I, Raw, RE, RR, Decision, Error>
        : ReadNotEncoded
      assertShape<Chain>(chain)
      return chain
    }

    return { 'sentence: must decide after read': true as const, decide }
  }
}

/**
 * Starts a sandwich at a static operation name. The name is the parent span's name and the
 * stem of the duration metric's name; the shell boundaries it opens are the only places a
 * span is created, so an operational cell emits its trace because it was constructed.
 */
const namedStart = <N extends string>(
  name: ValidOperationName<N>,
  options?: NamedCellOptions,
): CellStart<'named'> => ({
  stage: 'start',
  kind: 'named',
  name,
  options,
  store: undefined,
})

export const named: {
  <N extends string>(options?: NamedCellOptions): (name: ValidOperationName<N>) => CellStart<'named'>
  <N extends string>(name: ValidOperationName<N>, options?: NamedCellOptions): CellStart<'named'>
} = dual((args: IArguments) => typeof args[0] === 'string', namedStart)

export type WriterPhases = readonly ['read', 'decode', 'write']

export interface WriterHandlerRecord<Command extends InstrumentedCommandSchema, Raw, Out = unknown> {
  readonly Decoded: (
    command: Command['Type'],
    raw: Raw,
    capability: TransactionCapability,
  ) => Effect.Effect<Out, Out, Out>
  readonly CommandRejected: (
    rejected: CommandRejected,
    raw: Raw,
    capability: TransactionCapability,
  ) => Effect.Effect<Out, Out, Out>
}

export type WriterCell<I, RE, RR, H> =
  & Cell<
    I,
    Effect.Success<HandlerOutput<H>>,
    RE | Effect.Error<HandlerOutput<H>>,
    RR | Effect.Services<HandlerOutput<H>>
  >
  & { readonly phases: WriterPhases }

interface LegacyWriterDecodedChain<I, Raw, RE, RR, Command extends InstrumentedCommandSchema> {
  readonly 'sentence: must write after decode': true
  write<H extends WriterHandlerRecord<Command, Raw>>(handlers: H): WriterCell<I, RE, RR, H>
}

interface LegacyWriterReadChain<I, Raw, RE, RR> {
  readonly 'sentence: must decode after read': true
  decode<Command extends InstrumentedCommandSchema>(
    command: Command,
  ): [Raw] extends [Command['Encoded']] ? LegacyWriterDecodedChain<I, Raw, RE, RR, Command> : ReadNotEncoded
}

const writerImpl = (
  name: string,
  options?: NamedCellOptions,
): <I, Raw, RE, RR>(read: (command: I) => Effect.Effect<Raw, RE, RR>) => LegacyWriterReadChain<I, Raw, RE, RR> => {
  const histogram = histogramFor(name, options)
  const tracing = tracingOf(options)

  return <I, Raw, RE, RR>(read: (command: I) => Effect.Effect<Raw, RE, RR>): LegacyWriterReadChain<I, Raw, RE, RR> => {
    const stacktrace = String(new Error().stack)
    const decode = <Command extends InstrumentedCommandSchema>(
      command: Command,
    ): [Raw] extends [Command['Encoded']] ? LegacyWriterDecodedChain<I, Raw, RE, RR, Command> : ReadNotEncoded => {
      const write = <H extends WriterHandlerRecord<Command, Raw>>(handlers: H): WriterCell<I, RE, RR, H> => {
        type A = Effect.Success<HandlerOutput<H>>
        type WE = Effect.Error<HandlerOutput<H>>
        type WR = Effect.Services<HandlerOutput<H>>
        const onDecoded = handlers.Decoded
        assertShape<(decoded: Command['Type'], raw: Raw) => Effect.Effect<A, WE, WR>>(onDecoded)
        const decodedRun = (decoded: Command['Type'], raw: Raw, settle: Settle): Effect.Effect<A, WE, WR> =>
          Effect.gen(function*() {
            yield* annotateCell(tracing, annotateFields(command, decoded))
            yield* annotateCell(tracing, annotateCommand(command, decoded))
            yield* settle('success')
            return yield* withCellSpan(tracing, `${name}.write`, onDecoded(decoded, raw))
          })
        const run = (input: I): Effect.Effect<A, RE | WE, RR | WR> =>
          monitoredRun(name, stacktrace, undefined, tracing, histogram, (settle) =>
            Effect.gen(function*() {
              const raw = yield* withCellSpan(tracing, `${name}.read`, read(input))
              const written = yield* Result.match(Schema.decodeUnknownResult(command)(raw), {
                onFailure: (issue) => rejectedRun<Raw, A, WE, WR>(tracing, name, handlers, raw, issue.message, settle),
                onSuccess: (decoded) => decodedRun(decoded, raw, settle),
              })
              assertShape<A>(written)
              return written
            }))
        const cell = {
          [CellTypeId]: CellTypeId,
          run,
          phases: Object.freeze(['read', 'decode', 'write'] as const),
          ...Prototype,
        }
        assertShape<WriterCell<I, RE, RR, H>>(cell)
        return cell
      }
      const chain = { 'sentence: must write after decode': true as const, write }
      type Chain = [Raw] extends [Command['Encoded']] ? LegacyWriterDecodedChain<I, Raw, RE, RR, Command>
        : ReadNotEncoded
      assertShape<Chain>(chain)
      return chain
    }
    return { 'sentence: must decode after read': true as const, decode }
  }
}

/**
 * Starts a cell that reads and writes and decides nothing, at a static operation name. Use it
 * where no domain outcome is chosen: a reporter or sink that lays out what it read. A branch
 * that only picks how something looks belongs in the plain formatter `Decoded` calls; a branch
 * that picks a domain outcome means the operation is a decision, built with {@link named}.
 *
 * Compose with `pipe(writer(name, options?), read(read), decode(Command, { Decoded, CommandRejected }), write)`,
 * one call per phase: `read` gathers the command's `Encoded` form, the library decodes it with
 * `Command`, and the matching handler writes. The span, the command's declared attributes, the duration histogram
 * and its `result_class` are the same as {@link named}'s; there is no decide span and no
 * decision attribute.
 */
const writerStart = <N extends string>(
  name: ValidOperationName<N>,
  options?: NamedCellOptions,
): CellStart<'writer'> => ({
  stage: 'start',
  kind: 'writer',
  name,
  options,
  store: undefined,
})

export const writer: {
  <N extends string>(options?: NamedCellOptions): (name: ValidOperationName<N>) => CellStart<'writer'>
  <N extends string>(name: ValidOperationName<N>, options?: NamedCellOptions): CellStart<'writer'>
} = dual((args: IArguments) => typeof args[0] === 'string', writerStart)

type ValidHandlers<H, Decision extends DecisionSchema, Error extends DecisionSchema, Raw> = H extends
  HandlerRecord<Decision, Error, Raw> ? ExcessHandlers<H, Decision, Error>
  : HandlerRecord<Decision, Error, Raw>

type ValidWriterHandlers<H, Command extends InstrumentedCommandSchema, Raw> = H extends
  WriterHandlerRecord<Command, Raw> ? Top : WriterHandlerRecord<Command, Raw>

type WriteState =
  | DecidedChain<Top, Top, Top, Top, DecisionSchema, DecisionSchema, Top, boolean, Top>
  | WriterDecodedChain<Top, Top, Top, Top, InstrumentedCommandSchema, Top, boolean, Top>

type HandlerCommand<H> = H extends (value: never, ...args: infer Args) => Top
  ? Args extends [infer Raw, infer _Capability] ? Raw
  : Args extends [infer Raw] ? Raw
  : never
  : never

type HandlerCommands<H> = { readonly [K in keyof H]: HandlerCommand<H[K]> }[keyof H]

type RawCompatibility<Raw, Command> = [Command] extends [never] ? Top
  : [Raw] extends [Command] ? Top
  : InvalidReadCommand

type WriteResult<S> = S extends
  DecidedChain<infer I, infer _Raw, infer RE, infer RR, infer Decision, infer _Error, infer RS, infer _TX, infer H>
  ? WrittenFrom<I, RE, RS | RR, Decision, H>
  : S extends WriterDecodedChain<infer I, infer _Raw, infer RE, infer RR, infer _Command, infer RS, infer _TX, infer H>
    ? WriterCell<I, RE, RS | RR, H>
  : never

interface Write {
  <S extends WriteState>(self: S): WriteResult<S>
}

interface BuilderState {
  readonly kind: CellKind
  readonly name: string
  readonly options: NamedCellOptions | undefined
  readonly store: TransactionStore<never> | undefined
  readonly read: (input: never, capability: TransactionCapability) => Effect.Effect<Top, never, never>
  readonly handlers: object
}

interface NamedBuilderState extends BuilderState {
  readonly kind: 'named'
  readonly workflow:
    & WorkflowBrand<InstrumentedCommandSchema, DecisionSchema, DecisionSchema>
    & ((command: never) => Result.Result<Top, Top>)
}

interface WriterBuilderState extends BuilderState {
  readonly kind: 'writer'
  readonly command: InstrumentedCommandSchema
}

type RuntimeCell<R = never> = Cell<never, Top, never, R> & { readonly phases: Phases | WriterPhases }
type CapabilityRead = (
  input: never,
  capability: TransactionCapability,
) => Effect.Effect<Top, never, CurrentTransactionCapability>
type CapabilityHandler = (
  value: never,
  command: never,
  capability: TransactionCapability,
) => Effect.Effect<Top, never, CurrentTransactionCapability>

interface LegacyNamedInvoker {
  (read: CapabilityRead): {
    readonly decide: (workflow: NamedBuilderState['workflow']) => {
      readonly write: (handlers: object) => RuntimeCell<CurrentTransactionCapability>
    }
  }
}

interface LegacyWriterInvoker {
  (read: CapabilityRead): {
    readonly decode: (command: InstrumentedCommandSchema) => {
      readonly write: (handlers: object) => RuntimeCell<CurrentTransactionCapability>
    }
  }
}

const capabilityRead = (read: BuilderState['read']): CapabilityRead => (input) =>
  Effect.flatMap(CurrentTransactionCapability, (capability) => read(input, capability))

const capabilityHandlers = (handlers: object): object => {
  const entries = Object.entries(handlers).map(([tag, handler]) => {
    assertShape<CapabilityHandler>(handler)
    const wrapped: CapabilityHandler = (value, command) =>
      Effect.flatMap(CurrentTransactionCapability, (capability) => handler(value, command, capability))
    return [tag, wrapped] as const
  })
  return Object.fromEntries(entries)
}

const inTransaction = (
  store: TransactionStore<never>,
  cell: RuntimeCell<CurrentTransactionCapability>,
): RuntimeCell => ({
  ...cell,
  run: (input) =>
    store.transact((capability) =>
      cell.run(input).pipe(Effect.provideService(CurrentTransactionCapability, capability))
    ),
})

function buildNamedCell(state: NamedBuilderState): RuntimeCell {
  const start = namedImpl(state.name, state.options)
  assertShape<LegacyNamedInvoker>(start)
  const cell = start(capabilityRead(state.read))
    .decide(state.workflow)
    .write(capabilityHandlers(state.handlers))
  return inTransaction(state.store ?? identityTransactionStore, cell)
}

function buildWriterCell(state: WriterBuilderState): RuntimeCell {
  const start = writerImpl(state.name, state.options)
  assertShape<LegacyWriterInvoker>(start)
  const cell = start(capabilityRead(state.read))
    .decode(state.command)
    .write(capabilityHandlers(state.handlers))
  return inTransaction(state.store ?? identityTransactionStore, cell)
}

const identityTransactionStore = makeTransactionStore(<A, E>(effect: Effect.Effect<A, E, never>) => effect)

const writeImpl = (self: object): RuntimeCell => {
  assertShape<NamedBuilderState | WriterBuilderState>(self)
  return self.kind === 'named' ? buildNamedCell(self) : buildWriterCell(self)
}
assertShape<Write>(writeImpl)
export const write: Write = writeImpl

if (import.meta.vitest !== void 0) {
  // Dynamic: tsdown defines `import.meta.vitest` as `undefined`, so a static import would enter the published module graph.
  const { it } = await import('@systemfsoftware/vitest')
  const { SpanRecorder } = await import('@systemfsoftware/effect-spec-runtime')
  const { Array: Arr, Layer, Match, Option, Predicate } = await import('effect')
  const { make } = await import('./Workflow.js')

  const Operation = 'span.command.law'
  const LawDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/SpanLaw/Decision')

  class LawCommand extends Schema.TaggedClass<LawCommand, { readonly brand: unique symbol }>()('LawCommand', {
    length: Schema.Int,
  }) {
    static readonly [InstrumentationBrand] = { length: 'tests.span.length' } as const
  }

  class LawAdmitted extends Schema.TaggedClass<LawAdmitted, { readonly brand: unique symbol }>()('LawAdmitted', {
    length: Schema.Int,
  }) {
    readonly [LawDecisionTypeId] = LawDecisionTypeId
    static readonly [InstrumentationBrand] = { length: 'tests.span.admitted.length' } as const
  }

  class LawRefused extends Schema.TaggedClass<LawRefused, { readonly brand: unique symbol }>()('LawRefused', {
    why: Schema.String,
  }) {
    readonly [LawDecisionTypeId] = LawDecisionTypeId
  }

  class LawMalformed extends Schema.TaggedError<LawMalformed, { readonly brand: unique symbol }>()('LawMalformed', {
    length: Schema.Int,
  }) {
    readonly [LawDecisionTypeId] = LawDecisionTypeId
    override get message(): string {
      return `law length ${this.length} is malformed`
    }
  }

  const decideLawCommand = make({
    command: LawCommand,
    decision: Schema.Union([LawAdmitted, LawRefused]),
    error: LawMalformed,
    decide: (command): Result.Result<LawAdmitted | LawRefused, LawMalformed> =>
      Match.value(command.length < 0).pipe(
        Match.when(true, () => Result.fail(LawMalformed.make({ length: command.length }))),
        Match.when(false, () =>
          Match.value(command.length > 3).pipe(
            Match.when(true, () => Result.succeed(LawAdmitted.make({ length: command.length }))),
            Match.when(false, () => Result.succeed(LawRefused.make({ why: 'too short' }))),
            Match.exhaustive,
          )),
        Match.exhaustive,
      ),
  })

  const isLocalSpan = (parent: AnySpan): parent is Span => Predicate.hasProperty(parent, 'attributes')

  /** Every handler answers the encoded outcome's tag and the cell's own span, read from inside the write phase. */
  const observe = <Outcome>(outcome: Outcome) =>
    Effect.map(
      Effect.currentSpan,
      (span) => Option.some({ tag: tagOf(outcome), operation: Option.filter(span.parent, isLocalSpan) }),
    )

  const cell = pipe(
    named(Operation),
    read((command: LawCommand) => Effect.succeed(command)),
    decide(decideLawCommand, {
      LawAdmitted: observe,
      LawRefused: observe,
      LawMalformed: observe,
      CommandRejected: observe,
    }),
    write,
  )

  const AdmittedLength = Schema.Int.pipe(Schema.check(Schema.isGreaterThan(3)))
  const RefusedLength = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: -100, maximum: -1 })))
  const holds = (verdicts: ReadonlyArray<boolean>): boolean => Arr.every(verdicts, (verdict) => verdict)

  it.effect.prop(
    '∀c_Span_=Named',
    { of: [AdmittedLength], subject: cell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const observed = Option.getOrThrow(yield* run(LawCommand.make({ length })))
        return Option.getOrThrow(observed.operation).name === Operation
      }),
  )

  it.effect.prop(
    '∀c_Span_=Mapped',
    { of: [Schema.Int], subject: cell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const observed = Option.getOrThrow(yield* run(LawCommand.make({ length })))
        const attributes = Option.getOrThrow(observed.operation).attributes
        return holds([
          attributes.get('tests.span.length') === length,
          !attributes.has('length'),
        ])
      }),
  )

  it.effect.prop(
    '∀c_Span_=Decided',
    { of: [AdmittedLength], subject: cell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const observed = Option.getOrThrow(yield* run(LawCommand.make({ length })))
        const attributes = Option.getOrThrow(observed.operation).attributes
        return holds([
          attributes.get('app.span.command.law.decision') === observed.tag,
          attributes.get('tests.span.admitted.length') === length,
          !attributes.has('decision'),
        ])
      }),
  )

  it.effect.prop(
    '∀c_Span_=Refused',
    { of: [RefusedLength], subject: cell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const observed = Option.getOrThrow(yield* run(LawCommand.make({ length })))
        const attributes = Option.getOrThrow(observed.operation).attributes
        return holds([
          attributes.get('app.span.command.law.failure') === 'LawMalformed',
          !attributes.has('failure'),
          LawMalformed.make({ length }).message === `law length ${length} is malformed`,
        ])
      }),
  )

  const tracingName = 'span.command.tracing'

  const failureOf = <A, E>(outcome: Result.Result<A, E>): E => outcome.pipe(Result.flip, Result.getOrThrow)

  const captureRun = <A, E>(
    program: Effect.Effect<A, E, never>,
  ): Effect.Effect<
    {
      readonly outcome: Result.Result<A, E>
      readonly spans: ReadonlyArray<string>
      readonly spanAttributes: ReadonlyArray<ReadonlyArray<string>>
      readonly classes: ReadonlyArray<string>
    },
    never,
    never
  > =>
    Effect.gen(function*() {
      const recorder = SpanRecorder.make()
      const registry = Metric.MetricRegistry.defaultValue()
      const layer = Layer.succeed(Metric.MetricRegistry, registry)
      const outcome = yield* Effect.provide(Effect.result(Effect.withTracer(program, recorder.tracer)), layer)
      const snapshots = yield* Effect.provide(Metric.snapshot, layer)
      const classes = snapshots.map((snapshot) => String(Reflect.get(Object(snapshot.attributes), 'result_class')))
      return {
        outcome,
        spans: recorder.spans.map((span) => span.name),
        spanAttributes: recorder.spans.map((span) => [...span.attributes.keys()]),
        classes,
      }
    })

  const AnswerSchema = Schema.Union([LawCommand, LawAdmitted, LawRefused, LawMalformed, CommandRejected])
  type AnswerValue = Schema.Codec.Encoded<typeof AnswerSchema>

  const tracingAnswer = (value: AnswerValue): Effect.Effect<string> =>
    Effect.succeed(`admitted:${Reflect.get(Object(value), 'length')}`)

  const tracingCell = (tracing: NamedCellTracing) =>
    pipe(
      named(tracingName, { tracing }),
      read((command: LawCommand) => Effect.succeed(command)),
      decide(decideLawCommand, {
        LawAdmitted: tracingAnswer,
        LawRefused: tracingAnswer,
        LawMalformed: tracingAnswer,
        CommandRejected: tracingAnswer,
      }),
      write,
    )

  const fullCell = tracingCell('full')
  const metricsOnlyCell = tracingCell('metrics-only')

  it.effect.prop(
    '∀c_Tracing_=Default',
    { of: [AdmittedLength], subject: cell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const result = yield* captureRun(run(LawCommand.make({ length })))
        return holds([
          Result.isSuccess(result.outcome),
          result.spans.length === 3,
          result.spans[0] === Operation,
          result.spans[1] === `${Operation}.read`,
          result.spans[2] === `${Operation}.write`,
          result.spanAttributes.flat().includes('cell.name'),
          result.classes.length === 1,
          result.classes[0] === 'success',
        ])
      }),
  )

  it.effect.prop(
    '∀c_Tracing_=Full',
    { of: [AdmittedLength], subject: fullCell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const result = yield* captureRun(run(LawCommand.make({ length })))
        return holds([
          Result.getOrThrow(result.outcome) === `admitted:${length}`,
          result.spans.length === 3,
          result.spans[0] === tracingName,
          result.spans[1] === `${tracingName}.read`,
          result.spans[2] === `${tracingName}.write`,
          result.spanAttributes.flat().includes('cell.name'),
          result.classes.length === 1,
          result.classes[0] === 'success',
        ])
      }),
  )

  it.effect.prop(
    '∀c_Tracing_=MetricsOnly',
    { of: [AdmittedLength], subject: metricsOnlyCell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const result = yield* captureRun(run(LawCommand.make({ length })))
        return holds([
          Result.getOrThrow(result.outcome) === `admitted:${length}`,
          result.spans.length === 0,
          result.classes.length === 1,
          result.classes[0] === 'success',
        ])
      }),
  )

  const writerAnswer = (value: AnswerValue): Effect.Effect<string> =>
    Effect.succeed(`decoded:${Reflect.get(Object(value), 'length')}`)

  const writerCell = pipe(
    writer(tracingName, { tracing: 'metrics-only' }),
    read((input: LawCommand) => Effect.succeed({ _tag: 'LawCommand' as const, length: input.length })),
    decode(LawCommand, { Decoded: writerAnswer, CommandRejected: writerAnswer }),
    write,
  )

  it.effect.prop(
    '∀c_Tracing_=Writer',
    { of: [AdmittedLength], subject: writerCell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const result = yield* captureRun(run(LawCommand.make({ length })))
        return holds([
          Result.getOrThrow(result.outcome) === `decoded:${length}`,
          result.spans.length === 0,
          result.classes.length === 1,
          result.classes[0] === 'success',
        ])
      }),
  )

  const writeFailureAnswer = (value: AnswerValue): Effect.Effect<never, string> =>
    Effect.fail(`terminal closed:${Reflect.get(Object(value), 'length')}`)

  const FailureLength = Schema.Union([RefusedLength, AdmittedLength])

  const failureCell = pipe(
    named(tracingName, { tracing: 'metrics-only' }),
    read((command: LawCommand) =>
      command.length < 0
        ? Effect.fail(`store offline:${command.length}`)
        : Effect.succeed(command)
    ),
    decide(decideLawCommand, {
      LawAdmitted: writeFailureAnswer,
      LawRefused: writeFailureAnswer,
      LawMalformed: writeFailureAnswer,
      CommandRejected: writeFailureAnswer,
    }),
    write,
  )

  it.effect.prop(
    '∀c_Tracing_=Failures',
    { of: [FailureLength], subject: failureCell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        const result = yield* captureRun(run(LawCommand.make({ length })))
        const expected = length < 0 ? `store offline:${length}` : `terminal closed:${length}`
        return holds([
          failureOf(result.outcome) === expected,
          result.spans.length === 0,
          result.classes.length === 1,
          result.classes[0] === 'infrastructure',
        ])
      }),
  )

  const ambientObserved: Array<string> = []
  const ambientCell = pipe(
    named(tracingName, { tracing: 'metrics-only' }),
    read((command: LawCommand) =>
      Effect.gen(function*() {
        const span = yield* Effect.orDie(Effect.currentSpan)
        ambientObserved.push(`read:${span.name}`)
        return command
      })
    ),
    decide(decideLawCommand, {
      LawAdmitted: (decision) =>
        Effect.gen(function*() {
          const span = yield* Effect.orDie(Effect.currentSpan)
          ambientObserved.push(`write:${span.name}`)
          return `admitted:${decision.length}`
        }),
      LawRefused: tracingAnswer,
      LawMalformed: tracingAnswer,
      CommandRejected: tracingAnswer,
    }),
    write,
  )

  it.effect.prop(
    '∀c_Tracing_=Ambient',
    { of: [AdmittedLength], subject: ambientCell.run },
    (run, [length]) =>
      Effect.gen(function*() {
        ambientObserved.length = 0
        const result = yield* captureRun(Effect.withSpan(run(LawCommand.make({ length })), 'ambient.parent'))
        const names = [...ambientObserved]
        return holds([
          Result.getOrThrow(result.outcome) === `admitted:${length}`,
          result.spans.length === 1,
          result.spans[0] === 'ambient.parent',
          result.spanAttributes.flat().length === 0,
          names.length === 2,
          names[0] === 'read:ambient.parent',
          names[1] === 'write:ambient.parent',
        ])
      }),
  )
}
