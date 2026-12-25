/// <reference types="vitest/importMeta" />
import { Cause, Duration, Effect, Exit, Match, MutableRef, Option, Result, Schema, Stream } from 'effect'
import type { Span } from 'effect/Tracer'
import { make as makeMachine, run as runMachine, Service, work } from '../Machine.js'
import { decide as decideWorkflow, InstrumentationBrand, make as makeWorkflow } from '../Workflow.js'

type SpanValue = string | number | boolean | bigint | symbol | object | null | undefined

const currentSpan = Effect.orDie(Effect.currentSpan)

const snapshotOf = (span: Span) => ({
  name: span.name,
  attributes: Object.fromEntries(span.attributes),
})

const isRecord = (value: unknown): value is Readonly<Record<PropertyKey, SpanValue>> =>
  (typeof value === 'object' || typeof value === 'function') && value !== null

const tagOf = <Value>(value: Value): string => {
  if (!isRecord(value)) return typeof value === 'string' ? value : ''
  const tag = value['_tag']
  return typeof tag === 'string' ? tag : ''
}

const holds = (verdicts: ReadonlyArray<boolean>): boolean => verdicts.every((verdict) => verdict)

const recordField = <Value>(value: Value, field: string): SpanValue => isRecord(value) ? value[field] : undefined

const keysHoldingValue = <Value>(
  attributes: Readonly<Record<string, Value>>,
  value: Value,
): ReadonlyArray<string> => Object.entries(attributes).flatMap(([key, entry]) => entry === value ? [key] : [])

const sameKeySet = <Value>(actual: ReadonlyArray<Value>, expected: ReadonlyArray<Value>): boolean =>
  actual.length === expected.length && expected.every((key) => actual.includes(key))

const droppedKeysAbsent = <Value>(name: string, attributes: Readonly<Record<string, Value>>): boolean =>
  [
    `workflow.${name}.name`,
    `workflow.${name}.declared`,
    `app.${name}.decision`,
    `app.${name}.failure`,
  ].every((key) => attributes[key] === undefined)

const StockDetail = Schema.TaggedStruct('StockDetail', { note: Schema.String })

class ReserveStockCommand
  extends Schema.TaggedClass<ReserveStockCommand, { readonly brand: unique symbol }>()('ReserveStockCommand', {
    sku: Schema.String,
    quantity: Schema.Int,
    detail: StockDetail,
  })
{
  static readonly [InstrumentationBrand] = { sku: 'app.inventory.sku', quantity: 'app.inventory.quantity' } as const
}

type ReserveCommand = ReserveStockCommand

const StockFamily: unique symbol = Symbol.for('@systemfsoftware/effect-machine/tests/StockDecision')
type StockFamily = typeof StockFamily

class StockReserved extends Schema.TaggedClass<StockReserved, { readonly brand: unique symbol }>()('StockReserved', {
  sku: Schema.String,
  quantity: Schema.Int,
}) {
  readonly [StockFamily] = StockFamily
  static readonly [InstrumentationBrand] = { quantity: 'app.inventory.reserved.quantity' } as const
}

class StockBackordered
  extends Schema.TaggedClass<StockBackordered, { readonly brand: unique symbol }>()('StockBackordered', {
    short: Schema.Int,
  })
{
  readonly [StockFamily] = StockFamily
}

class StockRefused extends Schema.TaggedError<StockRefused, { readonly brand: unique symbol }>()('StockRefused', {
  sku: Schema.String,
  why: Schema.String,
}) {
  static readonly [InstrumentationBrand] = { why: 'app.inventory.refusal.why' } as const
  override get message(): string {
    return `stock refused: ${this.why}`
  }
}

class LaterFailure extends Schema.TaggedError<LaterFailure, { readonly brand: unique symbol }>()('LaterFailure', {
  reason: Schema.String,
}) {
  override get message(): string {
    return `later step failed: ${this.reason}`
  }
}

const reserveStock = makeWorkflow({
  name: 'inventory.reserve_stock',
  command: ReserveStockCommand,
  decision: Schema.Union([StockReserved, StockBackordered]),
  error: StockRefused,
  decide: (command: ReserveCommand) =>
    Match.value(command.quantity < 0).pipe(
      Match.when(true, () => Result.fail(StockRefused.make({ sku: command.sku, why: 'negative' }))),
      Match.when(false, () =>
        Match.value(command.quantity > 10).pipe(
          Match.when(true, () => Result.succeed(StockBackordered.make({ short: command.quantity - 10 }))),
          Match.when(false, () => Result.succeed(StockReserved.make({ sku: command.sku, quantity: command.quantity }))),
          Match.exhaustive,
        )),
      Match.exhaustive,
    ),
})

const adjustStock = makeWorkflow({
  name: 'inventory.adjust_stock',
  command: ReserveStockCommand,
  decision: Schema.Union([StockReserved, StockBackordered]),
  error: StockRefused,
  decide: (command: ReserveCommand) =>
    Match.value(command.quantity < 0).pipe(
      Match.when(true, () => Result.fail(StockRefused.make({ sku: command.sku, why: 'negative' }))),
      Match.when(false, () =>
        Match.value(command.quantity > 10).pipe(
          Match.when(true, () => Result.succeed(StockBackordered.make({ short: command.quantity - 10 }))),
          Match.when(false, () => Result.succeed(StockReserved.make({ sku: command.sku, quantity: command.quantity }))),
          Match.exhaustive,
        )),
      Match.exhaustive,
    ),
})

class LineHeld extends Schema.TaggedClass<LineHeld, { readonly brand: unique symbol }>()('LineHeld', {
  sku: Schema.String,
}) {
  readonly [StockFamily] = StockFamily
}

const holdLines = makeWorkflow({
  name: 'inventory.hold_lines',
  command: ReserveStockCommand,
  decision: Schema.Array(LineHeld),
  error: Schema.Never,
  decide: (command: ReserveCommand) =>
    Result.succeed(Array.from({ length: command.quantity }, () => LineHeld.make({ sku: command.sku }))),
})

class SkuLine extends Schema.TaggedClass<SkuLine, { readonly brand: unique symbol }>()('SkuLine', {
  sku: Schema.String,
}) {
  readonly [StockFamily] = StockFamily
  static readonly [InstrumentationBrand] = { sku: 'app.inventory.line.sku' } as const
}

class CountLine extends Schema.TaggedClass<CountLine, { readonly brand: unique symbol }>()('CountLine', {
  count: Schema.Int,
}) {
  readonly [StockFamily] = StockFamily
  static readonly [InstrumentationBrand] = { count: 'app.inventory.line.count' } as const
}

const lineClassByField = { none: LineHeld, sku: SkuLine, count: CountLine } as const

type Line = LineHeld | SkuLine | CountLine
type LineClass = typeof LineHeld | typeof SkuLine | typeof CountLine
type HiddenList = Schema.Schema<ReadonlyArray<Line>>

// Each list is annotated to a type that hides its event classes, so only `make` can see their labels.
const hiddenLists: Readonly<
  Record<
    'array' | 'nonEmpty' | 'mutable' | 'tuple' | 'rest' | 'unionOfLists' | 'branded' | 'ensured',
    (line: LineClass) => HiddenList
  >
> = {
  array: (line) => Schema.Array(line),
  nonEmpty: (line) => Schema.NonEmptyArray(line),
  mutable: (line) => Schema.mutable(Schema.Array(line)),
  tuple: (line) => Schema.Tuple([line]),
  rest: (line) => Schema.TupleWithRest(Schema.Tuple([LineHeld]), [line]),
  unionOfLists: (line) => Schema.Union([Schema.Array(LineHeld), Schema.Array(line)]),
  branded: (line) => Schema.Array(line.pipe(Schema.brand('Branded'))),
  ensured: (line) => Schema.ArrayEnsure(line),
}

const HiddenForm = Schema.Literals([
  'array',
  'nonEmpty',
  'mutable',
  'tuple',
  'rest',
  'unionOfLists',
  'branded',
  'ensured',
])

const refusalOf = <Made>(make: () => Made): Effect.Effect<string> =>
  Effect.map(Effect.exit(Effect.sync(make)), (exit) =>
    Exit.match(exit, {
      onSuccess: () => 'accepted',
      onFailure: (cause) => String(Cause.squash(cause)),
    }))

const listWorkflowOf = (make: typeof makeWorkflow, decision: HiddenList) => () =>
  make({
    name: 'inventory.hidden_lines',
    command: ReserveStockCommand,
    decision,
    error: Schema.Never,
    decide: () => Result.succeed<ReadonlyArray<Line>>([]),
  })

// Each thunk counts its calls: `make` must refuse these without ever running one.
const suspended = <S extends Schema.Constraint>(calls: MutableRef.MutableRef<number>, schema: S) =>
  Schema.suspend(() => {
    MutableRef.increment(calls)
    return schema
  })

type OneLine = Schema.Schema<Line>

const variantWorkflowOf = (make: typeof makeWorkflow, decision: OneLine) => () =>
  make({
    name: 'inventory.hidden_lines',
    command: ReserveStockCommand,
    decision,
    error: Schema.Never,
    decide: () => Result.succeed<Line>(LineHeld.make({ sku: 'held' })),
  })

const checked = <S extends Schema.Top & { readonly Type: object }>(schema: S) => schema.check(Schema.isMinProperties(0))

const unreadableAnswers: Readonly<
  Record<
    | 'suspendedEvent'
    | 'annotatedEvent'
    | 'checkedEvent'
    | 'suspendedBesideReadable'
    | 'suspendedList'
    | 'suspendedVariant'
    | 'unionWithSuspendedList',
    (make: typeof makeWorkflow, line: LineClass, calls: MutableRef.MutableRef<number>) => () => void
  >
> = {
  suspendedEvent: (make, line, calls) => listWorkflowOf(make, Schema.Array(suspended(calls, line))),
  annotatedEvent: (make, line) => listWorkflowOf(make, Schema.Array(line.annotate({ title: 'event' }))),
  checkedEvent: (make, line) => listWorkflowOf(make, Schema.Array(checked(line))),
  suspendedBesideReadable: (make, line, calls) =>
    listWorkflowOf(make, Schema.Array(Schema.Union([LineHeld, suspended(calls, line)]))),
  suspendedList: (make, line, calls) => listWorkflowOf(make, suspended(calls, Schema.Array(line))),
  suspendedVariant: (make, line, calls) => variantWorkflowOf(make, suspended(calls, Schema.Union([LineHeld, line]))),
  unionWithSuspendedList: (make, line, calls) =>
    listWorkflowOf(make, Schema.Union([Schema.Array(LineHeld), suspended(calls, Schema.Array(line))])),
}

const UnreadableForm = Schema.Literals([
  'suspendedEvent',
  'annotatedEvent',
  'checkedEvent',
  'suspendedBesideReadable',
  'suspendedList',
  'suspendedVariant',
  'unionWithSuspendedList',
])

const variantAnswers: Readonly<Record<'direct' | 'suspendedMember' | 'annotatedMember', (line: LineClass) => OneLine>> =
  {
    direct: (line) => Schema.Union([LineHeld, line]),
    suspendedMember: (line) => Schema.Union([LineHeld, Schema.suspend(() => line)]),
    annotatedMember: (line) => Schema.Union([LineHeld, line.annotate({ title: 'variant' })]),
  }

const LineCount = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 5 })))
const SmallQuantity = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 10 })))

const workflowKeysOf = <Value>(attributes: Readonly<Record<string, Value>>): ReadonlyArray<string> =>
  Object.keys(attributes).filter((key) => key.startsWith('workflow.'))

const labelKeysOf = <Value>(attributes: Readonly<Record<string, Value>>): ReadonlyArray<string> =>
  Object.keys(attributes).filter((key) => key.startsWith('app.'))

const runKeys = (name: string, run: string): ReadonlyArray<string> =>
  ['command_tag', 'member_tags', 'outcome', 'result_class'].map((field) => `workflow.${name}.${run}${field}`)

const repeatedKeys = (name: string, count: number): ReadonlyArray<string> => [
  ...Array.from({ length: Math.min(count, 8) }, (_, index) => index === 0 ? '' : `${index + 1}.`)
    .flatMap((run) => runKeys(name, run)),
  ...count > 8 ? [`workflow.${name}.omitted`] : [],
]

const listAnswer = (decide: typeof decideWorkflow, command: ReserveCommand) =>
  Effect.withSpan(
    Effect.gen(function*() {
      const events = yield* decide(holdLines, command)
      return { events, span: snapshotOf(yield* currentSpan) }
    }),
    'list.operation',
  )

const refusedThenReserved = (decide: typeof decideWorkflow, first: ReserveCommand, second: ReserveCommand) =>
  Effect.withSpan(
    Effect.gen(function*() {
      yield* Effect.exit(decide(reserveStock, first))
      yield* decide(reserveStock, second)
      return snapshotOf(yield* currentSpan)
    }),
    'retry.operation',
  )

const PositiveQuantity = Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0)))
const NegativeQuantity = Schema.Int.pipe(Schema.check(Schema.isLessThan(0)))
const RepeatCount = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 1, maximum: 12 })))

const commandOf = (sku: string, quantity: number): ReserveCommand =>
  ReserveStockCommand.make({ sku, quantity, detail: StockDetail.make({ note: 'stock check' }) })

const labelledSku = (sku: string): string => `sku:${sku}`

type DecisionValue = StockReserved | StockBackordered
type OperationError = StockRefused | LaterFailure

type ExitSummary =
  | { readonly ok: true; readonly value: DecisionValue }
  | { readonly ok: false; readonly errorTag: string }

const exitSummaryOf = (exit: Exit.Exit<DecisionValue, OperationError>): ExitSummary =>
  Exit.match(exit, {
    onSuccess: (value) => ({ ok: true, value }),
    onFailure: (cause) => ({ ok: false, errorTag: tagOf(Cause.squash(cause)) }),
  })

const expectedSuccessTag = (quantity: number): string => quantity > 10 ? 'StockBackordered' : 'StockReserved'

const runUnderParent = (
  decide: typeof decideWorkflow,
  command: ReserveCommand,
  afterDecision: 'write' | 'fail' = 'write',
) =>
  Effect.gen(function*() {
    let operationSpan: Span | undefined
    let readName = ''
    let writeName: string | undefined
    const operation = Effect.fn('plain.operation')(function*(input: ReserveCommand) {
      operationSpan = yield* currentSpan
      readName = yield* Effect.withSpan(
        Effect.gen(function*() {
          const span = yield* currentSpan
          return span.name
        }),
        'plain.read',
      )
      const outcome = yield* decide(reserveStock, input)
      if (afterDecision === 'fail') {
        return yield* LaterFailure.make({ reason: 'after decision' })
      }
      writeName = yield* Effect.withSpan(
        Effect.gen(function*() {
          const span = yield* currentSpan
          return span.name
        }),
        'plain.write',
      )
      return outcome
    })
    const ran = yield* Effect.withSpan(
      Effect.gen(function*() {
        const parentSpan = yield* currentSpan
        const exit = yield* Effect.exit(operation(command))
        return { parentSpan, exit }
      }),
      'plain.parent',
    )
    const { parentSpan, exit } = ran
    return {
      parent: snapshotOf(parentSpan),
      operation: operationSpan === undefined ? { name: '', attributes: {} } : snapshotOf(operationSpan),
      readName,
      writeName,
      exit: exitSummaryOf(exit),
    }
  })

const StockAnswer = Schema.TaggedStruct('StockAnswer', { onHand: Schema.Int })
type StockAnswerValue = typeof StockAnswer.Type

class StockService extends Service<StockService, {
  readonly readStock: (sku: string) => Effect.Effect<StockAnswerValue, never>
}>()('@systemfsoftware/effect-machine/tests/StockService') {}

const Reserving = Schema.TaggedStruct('Reserving', { sku: Schema.String, quantity: Schema.Int })
const Settled = Schema.TaggedStruct('Settled', { text: Schema.String })

const stockMachine = makeMachine({
  outcomes: [Settled],
  start: (input: { readonly sku: string; readonly quantity: number }) => Reserving.make(input),
  states: {
    Reserving: work(Reserving, {
      run: (state) => StockService.calls.readStock(state.sku),
      answer: StockAnswer,
      within: () => Duration.seconds(1),
      decide: {
        workflow: reserveStock,
        command: (state, answer) =>
          ReserveStockCommand.make({
            sku: state.sku,
            quantity: state.quantity,
            detail: StockDetail.make({ note: `on-hand-${answer.onHand}` }),
          }),
      },
      on: {
        StockReserved: (_state, decision) => Settled.make({ text: `reserved-${decision.quantity}` }),
        StockBackordered: (_state, decision) => Settled.make({ text: `backordered-${decision.short}` }),
        StockRefused: (_state, fact) => Settled.make({ text: `refused-${fact.why}` }),
        Undecodable: () => Settled.make({ text: 'undecodable' }),
        TimedOut: () => Settled.make({ text: 'timedout' }),
      },
    }),
  },
})

const repeatedDecision = (decide: typeof decideWorkflow, sku: string, count: number) =>
  Effect.withSpan(
    Effect.gen(function*() {
      const labelled = labelledSku(sku)
      for (let index = 1; index <= count; index += 1) {
        yield* decide(reserveStock, commandOf(labelled, index * 2))
      }
      return snapshotOf(yield* currentSpan)
    }),
    'repeat.operation',
  )

const runStockMachine = (sku: string, quantity: number) =>
  Effect.gen(function*() {
    let workSpan: Span | undefined
    const layer = StockService.layer({
      readStock: (value) =>
        Effect.gen(function*() {
          const span = yield* Effect.option(Effect.currentSpan)
          if (Option.isSome(span)) workSpan = span.value
          return StockAnswer.make({ onHand: value.length })
        }),
    })
    const outcome = yield* runMachine(stockMachine, {
      input: { sku, quantity },
      signals: Stream.empty,
      layer,
    })
    return {
      outcome,
      span: workSpan === undefined ? { name: '', attributes: {} } : snapshotOf(workSpan),
    }
  })

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')

  it.effect.prop(
    '∀q_PlainOperation_=Recorded',
    { of: [Schema.String, PositiveQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const ran = yield* runUnderParent(decide, commandOf(labelled, quantity))
        const attributes = ran.operation.attributes
        const expectedTag = expectedSuccessTag(quantity)
        const expectedQuantityKeys = expectedTag === 'StockReserved'
          ? ['app.inventory.quantity', 'app.inventory.reserved.quantity']
          : ['app.inventory.quantity']
        return holds([
          ran.parent.name === 'plain.parent',
          Object.keys(ran.parent.attributes).length === 0,
          ran.operation.name === 'plain.operation',
          ran.readName === 'plain.read',
          ran.writeName === 'plain.write',
          ran.exit.ok && tagOf(ran.exit.value) === expectedTag,
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === expectedTag,
          attributes['workflow.inventory.reserve_stock.result_class'] === 'success',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          attributes['app.inventory.sku'] === labelled,
          attributes['app.inventory.quantity'] === quantity,
          sameKeySet(keysHoldingValue(attributes, labelled), ['app.inventory.sku']),
          sameKeySet(keysHoldingValue(attributes, quantity), expectedQuantityKeys),
          recordField(attributes['workflow.inventory.reserve_stock.member_tags'], 'detail') === 'StockDetail',
          expectedTag === 'StockReserved'
            ? attributes['app.inventory.reserved.quantity'] === quantity
            : attributes['app.inventory.reserved.quantity'] === undefined,
        ])
      }),
  )

  it.effect.prop(
    '∀q_PlainRefusal_=Recorded',
    { of: [Schema.String, NegativeQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const ran = yield* runUnderParent(decide, commandOf(labelled, quantity))
        const attributes = ran.operation.attributes
        return holds([
          !ran.exit.ok && ran.exit.errorTag === 'StockRefused',
          ran.operation.name === 'plain.operation',
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === 'StockRefused',
          attributes['workflow.inventory.reserve_stock.result_class'] === 'failure',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          attributes['app.inventory.refusal.why'] === 'negative',
          attributes['app.inventory.reserved.quantity'] === undefined,
          sameKeySet(keysHoldingValue(attributes, labelled), ['app.inventory.sku']),
          sameKeySet(keysHoldingValue(attributes, quantity), ['app.inventory.quantity']),
          sameKeySet(keysHoldingValue(attributes, 'negative'), ['app.inventory.refusal.why']),
          recordField(attributes['workflow.inventory.reserve_stock.member_tags'], 'detail') === 'StockDetail',
          Object.keys(ran.parent.attributes).length === 0,
        ])
      }),
  )

  it.effect.prop(
    '∀q_LaterStep_=Recorded',
    { of: [Schema.String, PositiveQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const ran = yield* runUnderParent(decide, commandOf(labelled, quantity), 'fail')
        const attributes = ran.operation.attributes
        const expectedTag = expectedSuccessTag(quantity)
        const expectedQuantityKeys = expectedTag === 'StockReserved'
          ? ['app.inventory.quantity', 'app.inventory.reserved.quantity']
          : ['app.inventory.quantity']
        return holds([
          !ran.exit.ok && ran.exit.errorTag === 'LaterFailure',
          ran.writeName === undefined,
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === expectedTag,
          attributes['workflow.inventory.reserve_stock.result_class'] === 'success',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          attributes['app.inventory.sku'] === labelled,
          sameKeySet(keysHoldingValue(attributes, labelled), ['app.inventory.sku']),
          sameKeySet(keysHoldingValue(attributes, quantity), expectedQuantityKeys),
          Object.keys(ran.parent.attributes).length === 0,
        ])
      }),
  )

  it.effect.prop(
    '∀q_ParentSpan_=Untouched',
    { of: [Schema.String, PositiveQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const ran = yield* runUnderParent(decide, commandOf(labelled, quantity))
        const attributes = ran.operation.attributes
        return holds([
          ran.parent.name === 'plain.parent',
          ran.parent.attributes['workflow.inventory.reserve_stock.outcome'] === undefined,
          Object.keys(ran.parent.attributes).length === 0,
          ran.operation.name === 'plain.operation',
          attributes['workflow.inventory.reserve_stock.outcome'] === expectedSuccessTag(quantity),
          attributes['workflow.inventory.reserve_stock.result_class'] === 'success',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
        ])
      }),
  )

  it.effect.prop(
    '∀q_MachineRun_=Recorded',
    { of: [Schema.String, PositiveQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const pure = yield* decide(reserveStock, commandOf(labelled, quantity))
        const ran = yield* runStockMachine(labelled, quantity)
        const attributes = ran.span.attributes
        const expectedTag = expectedSuccessTag(quantity)
        const expectedText = expectedTag === 'StockReserved'
          ? `reserved-${quantity}`
          : `backordered-${quantity - 10}`
        const expectedQuantityKeys = expectedTag === 'StockReserved'
          ? ['app.inventory.quantity', 'app.inventory.reserved.quantity']
          : ['app.inventory.quantity']
        return holds([
          tagOf(pure) === expectedTag,
          ran.span.name === 'createEffectLogic',
          tagOf(ran.outcome) === 'Settled',
          recordField(ran.outcome, 'text') === expectedText,
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === expectedTag,
          attributes['workflow.inventory.reserve_stock.result_class'] === 'success',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          attributes['app.inventory.sku'] === labelled,
          sameKeySet(keysHoldingValue(attributes, labelled), ['app.inventory.sku']),
          sameKeySet(keysHoldingValue(attributes, quantity), expectedQuantityKeys),
          recordField(attributes['workflow.inventory.reserve_stock.member_tags'], 'detail') === 'StockDetail',
          expectedTag === 'StockReserved'
            ? attributes['app.inventory.reserved.quantity'] === quantity
            : attributes['app.inventory.reserved.quantity'] === undefined,
        ])
      }),
  )

  it.effect.prop(
    '∀q_MachineRefusal_=Recorded',
    { of: [Schema.String, NegativeQuantity], subject: decideWorkflow },
    (decide, [sku, quantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const pure = exitSummaryOf(yield* Effect.exit(decide(reserveStock, commandOf(labelled, quantity))))
        const ran = yield* runStockMachine(labelled, quantity)
        const attributes = ran.span.attributes
        return holds([
          !pure.ok && pure.errorTag === 'StockRefused',
          ran.span.name === 'createEffectLogic',
          tagOf(ran.outcome) === 'Settled',
          recordField(ran.outcome, 'text') === 'refused-negative',
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === 'StockRefused',
          attributes['workflow.inventory.reserve_stock.result_class'] === 'failure',
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          attributes['app.inventory.refusal.why'] === 'negative',
          sameKeySet(keysHoldingValue(attributes, labelled), ['app.inventory.sku']),
          sameKeySet(keysHoldingValue(attributes, quantity), ['app.inventory.quantity']),
          sameKeySet(keysHoldingValue(attributes, 'negative'), ['app.inventory.refusal.why']),
          recordField(attributes['workflow.inventory.reserve_stock.member_tags'], 'detail') === 'StockDetail',
        ])
      }),
  )

  it.effect.prop(
    '∀n_RepeatedDecision_=Bounded',
    { of: [Schema.String, RepeatCount], subject: decideWorkflow },
    (decide, [sku, count]) =>
      Effect.gen(function*() {
        const labelled = `sku:${sku}`
        const span = yield* repeatedDecision(decide, sku, count)
        const attributes = span.attributes
        return span.name === 'repeat.operation' &&
          sameKeySet(workflowKeysOf(attributes), repeatedKeys('inventory.reserve_stock', count)) &&
          sameKeySet(labelKeysOf(attributes), [
            'app.inventory.sku',
            'app.inventory.quantity',
            'app.inventory.reserved.quantity',
          ]) &&
          attributes['app.inventory.sku'] === labelled &&
          attributes['app.inventory.quantity'] === 2 &&
          attributes['app.inventory.reserved.quantity'] === 2 &&
          attributes['workflow.inventory.reserve_stock.outcome'] === 'StockReserved' &&
          (count < 2
            ? attributes['workflow.inventory.reserve_stock.2.outcome'] === undefined
            : attributes['workflow.inventory.reserve_stock.2.outcome'] === 'StockReserved') &&
          (count < 6
            ? attributes['workflow.inventory.reserve_stock.6.outcome'] === undefined
            : attributes['workflow.inventory.reserve_stock.6.outcome'] === 'StockBackordered') &&
          (count < 8
            ? attributes['workflow.inventory.reserve_stock.8.outcome'] === undefined
            : attributes['workflow.inventory.reserve_stock.8.outcome'] === 'StockBackordered') &&
          attributes['workflow.inventory.reserve_stock.omitted'] === (count > 8 ? count - 8 : undefined)
      }),
  )

  it.effect.prop(
    '∀q_SecondRun_=Unlabelled',
    { of: [Schema.String, NegativeQuantity, SmallQuantity], subject: decideWorkflow },
    (decide, [sku, refusedQuantity, reservedQuantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const span = yield* refusedThenReserved(
          decide,
          commandOf(labelled, refusedQuantity),
          commandOf(labelled, reservedQuantity),
        )
        const attributes = span.attributes
        return holds([
          sameKeySet(labelKeysOf(attributes), [
            'app.inventory.sku',
            'app.inventory.quantity',
            'app.inventory.refusal.why',
          ]),
          attributes['app.inventory.quantity'] === refusedQuantity,
          attributes['workflow.inventory.reserve_stock.outcome'] === 'StockRefused',
          attributes['workflow.inventory.reserve_stock.2.outcome'] === 'StockReserved',
          attributes['workflow.inventory.reserve_stock.2.result_class'] === 'success',
        ])
      }),
  )

  it.effect.prop(
    '∀n_ListAnswer_=Counted',
    { of: [Schema.String, LineCount], subject: decideWorkflow },
    (decide, [sku, count]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const { events, span } = yield* listAnswer(decide, commandOf(labelled, count))
        const attributes = span.attributes
        return holds([
          events.length === count,
          attributes['workflow.inventory.hold_lines.outcome'] === `list:${count}`,
          attributes['workflow.inventory.hold_lines.result_class'] === 'success',
          sameKeySet(workflowKeysOf(attributes), runKeys('inventory.hold_lines', '')),
          sameKeySet(labelKeysOf(attributes), ['app.inventory.sku', 'app.inventory.quantity']),
        ])
      }),
  )

  it.effect.prop(
    '∀s_HiddenList_=RefusedIffLabelled',
    {
      of: [HiddenForm, Schema.Literals(['none', 'sku', 'count'])],
      subject: makeWorkflow,
      cover: {
        labelled: [(_form, field) => field !== 'none', 0.05],
        plain: [(_form, field) => field === 'none', 0.05],
      },
    },
    (make, [form, field]) =>
      Effect.map(
        refusalOf(listWorkflowOf(make, hiddenLists[form](lineClassByField[field]))),
        (refusal) =>
          refusal === (field === 'none'
            ? 'accepted'
            : `TypeError: "${field}" is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant`),
      ),
  )

  it.effect.prop(
    '∀s_UnreadableEvent_=Refused',
    {
      of: [UnreadableForm, Schema.Literals(['none', 'sku', 'count'])],
      subject: makeWorkflow,
      cover: {
        labelled: [(_form, field) => field !== 'none', 0.05],
        plain: [(_form, field) => field === 'none', 0.05],
      },
    },
    (make, [form, field]) =>
      Effect.gen(function*() {
        const calls = MutableRef.make(0)
        const refusal = yield* refusalOf(unreadableAnswers[form](make, lineClassByField[field], calls))
        return holds([
          refusal ===
            `TypeError: workflow "inventory.hidden_lines": make cannot read the class of an event in its answer, so that class's labels would be lost; list the class itself, not a schema that defers or rebuilds it (Schema.suspend, .annotate, .check)`,
          MutableRef.get(calls) === 0,
        ])
      }),
  )

  it.effect.prop(
    '∀s_LabelledVariant_=Accepted',
    {
      of: [Schema.Literals(['direct', 'suspendedMember', 'annotatedMember']), Schema.Literals(['sku', 'count'])],
      subject: makeWorkflow,
      cover: {
        sku: [(_form, field) => field === 'sku', 0.05],
        count: [(_form, field) => field === 'count', 0.05],
      },
    },
    (make, [form, field]) =>
      Effect.map(
        refusalOf(variantWorkflowOf(make, variantAnswers[form](lineClassByField[field]))),
        (refusal) => refusal === 'accepted',
      ),
  )

  it.effect.prop(
    '∀q_TwoDecisions_=Distinct',
    { of: [Schema.String, PositiveQuantity, PositiveQuantity], subject: decideWorkflow },
    (decide, [sku, reserveQuantity, adjustQuantity]) =>
      Effect.gen(function*() {
        const labelled = labelledSku(sku)
        const operation = Effect.fn('pair.operation')(function*() {
          yield* decide(reserveStock, commandOf(labelled, reserveQuantity))
          yield* decide(adjustStock, commandOf(labelled, adjustQuantity))
          return snapshotOf(yield* currentSpan)
        })
        const span = yield* operation()
        const attributes = span.attributes
        return holds([
          attributes['workflow.inventory.reserve_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.adjust_stock.command_tag'] === 'ReserveStockCommand',
          attributes['workflow.inventory.reserve_stock.outcome'] === expectedSuccessTag(reserveQuantity),
          attributes['workflow.inventory.adjust_stock.outcome'] === expectedSuccessTag(adjustQuantity),
          droppedKeysAbsent('inventory.reserve_stock', attributes),
          droppedKeysAbsent('inventory.adjust_stock', attributes),
        ])
      }),
  )
}
