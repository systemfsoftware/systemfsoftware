import { Workflow } from '@systemfsoftware/effect-cell-types'
import { Boundary } from '@systemfsoftware/proved-cell'
import { Match, Schema, SchemaTransformation } from 'effect'

export const Note = Schema.String.pipe(Schema.check(Schema.isMaxCodePoints(64)))

export const LineWire = Schema.Struct({
  $: Schema.Literal('Line'),
  sku: Schema.Finite,
  qty: Schema.Finite,
  unit: Schema.Finite,
})
export type LineWire = typeof LineWire.Type

export const Line = Schema.Struct({
  sku: Schema.toType(Boundary.U32),
  qty: Schema.toType(Boundary.U32),
  unit: Schema.toType(Boundary.U32),
})
export type Line = typeof Line.Type

export type LineCodec = Schema.Codec<Line, LineWire>
export const LineCodec: LineCodec = LineWire.pipe(
  Schema.decodeTo(
    Schema.Struct({ sku: Boundary.U32, qty: Boundary.U32, unit: Boundary.U32 }),
    SchemaTransformation.transform({
      decode: (wire) => ({ sku: wire.sku, qty: wire.qty, unit: wire.unit }),
      encode: (value) => ({ $: 'Line', sku: value.sku, qty: value.qty, unit: value.unit }),
    }),
  ),
)

export type ConsWire =
  | { readonly $: 'Nil' }
  | { readonly $: 'Con'; readonly head: LineWire; readonly tail: ConsWire }

export const ConsWire: Schema.Codec<ConsWire> = Schema.Union([
  Schema.Struct({ $: Schema.Literal('Nil') }),
  Schema.Struct({
    $: Schema.Literal('Con'),
    head: LineWire,
    tail: Schema.suspend(() => ConsWire),
  }),
])

const unwind: (node: ConsWire) => ReadonlyArray<LineWire> = Match.type<ConsWire>().pipe(
  Match.discriminatorsExhaustive('$')({
    Nil: () => [],
    Con: (node) => [node.head, ...unwind(node.tail)],
  }),
)

const cons = (lines: ReadonlyArray<LineWire>): ConsWire =>
  lines.reduceRight<ConsWire>((tail, head) => ({ $: 'Con', head, tail }), { $: 'Nil' })

const LinesCodec = ConsWire.pipe(
  Schema.decodeTo(
    Schema.Array(LineCodec).pipe(Schema.check(Schema.isMaxLength(8))),
    SchemaTransformation.transform({
      decode: unwind,
      encode: cons,
    }),
  ),
)

export const OrderWire = Schema.Struct({
  $: Schema.Literal('Order'),
  id: Schema.Finite,
  lines: ConsWire,
  note: Schema.String,
})
export type OrderWire = typeof OrderWire.Type

export const Order = Schema.Struct({
  id: Schema.toType(Boundary.U32),
  lines: Schema.toType(Schema.Array(Line).pipe(Schema.check(Schema.isMaxLength(8)))),
  note: Schema.toType(Note),
})
export type Order = typeof Order.Type

export type OrderCodec = Schema.Codec<Order, OrderWire>
export const OrderCodec: OrderCodec = OrderWire.pipe(
  Schema.decodeTo(
    Schema.Struct({ id: Boundary.U32, lines: LinesCodec, note: Note }),
    SchemaTransformation.transform({
      decode: (wire) => ({ id: wire.id, lines: wire.lines, note: wire.note }),
      encode: (value) => ({ $: 'Order', id: value.id, lines: value.lines, note: value.note }),
    }),
  ),
)

const EmptyId = Schema.TaggedStruct('EmptyId', {})
const EmptyLines = Schema.TaggedStruct('EmptyLines', {})
const TooManyLines = Schema.TaggedStruct('TooManyLines', {})
const LineOutOfRange = Schema.TaggedStruct('LineOutOfRange', {})
const NoteTooLong = Schema.TaggedStruct('NoteTooLong', {})
const StampWentBack = Schema.TaggedStruct('StampWentBack', {})
const PriceMismatch = Schema.TaggedStruct('PriceMismatch', {})

export const Reason = Schema.Union([
  EmptyId,
  EmptyLines,
  TooManyLines,
  LineOutOfRange,
  NoteTooLong,
  StampWentBack,
  PriceMismatch,
])
export type Reason = typeof Reason.Type

export const ReasonWire = Schema.Struct({
  $: Schema.Literals([
    'EmptyId',
    'EmptyLines',
    'TooManyLines',
    'LineOutOfRange',
    'NoteTooLong',
    'StampWentBack',
    'PriceMismatch',
  ]),
})
export type ReasonWire = typeof ReasonWire.Type

export type ReasonCodec = Schema.Codec<Reason, ReasonWire>
export const ReasonCodec: ReasonCodec = ReasonWire.pipe(
  Schema.decodeTo(
    Reason,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: wire.$ }),
      encode: (value) => ({ $: value._tag }),
    }),
  ),
)

export const CellError = Schema.TaggedStruct('CellError', { reason: Reason })
export type CellError = typeof CellError.Type

export const CellErrorWire = Schema.Struct({ $: Schema.Literal('CellError'), reason: ReasonWire })
export type CellErrorWire = typeof CellErrorWire.Type

const CellErrorFields = Schema.TaggedStruct('CellError', { reason: ReasonCodec })

export type CellErrorCodec = Schema.Codec<CellError, CellErrorWire>
export const CellErrorCodec: CellErrorCodec = CellErrorWire.pipe(
  Schema.decodeTo(
    CellErrorFields,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'CellError', reason: wire.reason }),
      encode: (value) => ({ $: 'CellError', reason: value.reason }),
    }),
  ),
)

export const SubmittedWire = Schema.Struct({
  $: Schema.Literal('Submitted'),
  order: OrderWire,
  total: Schema.Finite,
  at: Boundary.StampWire,
})
export type SubmittedWire = typeof SubmittedWire.Type

export const Submitted = Schema.TaggedStruct('Submitted', {
  order: Order,
  total: Schema.toType(Boundary.U32),
  at: Schema.toType(Boundary.U64),
})
export type Submitted = typeof Submitted.Type

const SubmittedFields = Schema.TaggedStruct('Submitted', {
  order: OrderCodec,
  total: Boundary.U32,
  at: Boundary.U64FromStamp,
})

export type SubmittedCodec = Schema.Codec<Submitted, SubmittedWire>
export const SubmittedCodec: SubmittedCodec = SubmittedWire.pipe(
  Schema.decodeTo(
    SubmittedFields,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'Submitted', order: wire.order, total: wire.total, at: wire.at }),
      encode: (value) => ({ $: 'Submitted', order: value.order, total: value.total, at: value.at }),
    }),
  ),
)

export const ApprovedWire = Schema.Struct({
  $: Schema.Literal('Approved'),
  order: OrderWire,
  total: Schema.Finite,
  submitted_at: Boundary.StampWire,
  decided_at: Boundary.StampWire,
})
export type ApprovedWire = typeof ApprovedWire.Type

export const Approved = Schema.TaggedStruct('Approved', {
  order: Order,
  total: Schema.toType(Boundary.U32),
  submitted_at: Schema.toType(Boundary.U64),
  decided_at: Schema.toType(Boundary.U64),
})
export type Approved = typeof Approved.Type

const ApprovedFields = Schema.TaggedStruct('Approved', {
  order: OrderCodec,
  total: Boundary.U32,
  submitted_at: Boundary.U64FromStamp,
  decided_at: Boundary.U64FromStamp,
})

export type ApprovedCodec = Schema.Codec<Approved, ApprovedWire>
export const ApprovedCodec: ApprovedCodec = ApprovedWire.pipe(
  Schema.decodeTo(
    ApprovedFields,
    SchemaTransformation.transform({
      decode: (wire) => ({
        _tag: 'Approved',
        order: wire.order,
        total: wire.total,
        submitted_at: wire.submitted_at,
        decided_at: wire.decided_at,
      }),
      encode: (value) => ({
        $: 'Approved',
        order: value.order,
        total: value.total,
        submitted_at: value.submitted_at,
        decided_at: value.decided_at,
      }),
    }),
  ),
)

export const RejectedWire = Schema.Struct({
  $: Schema.Literal('Rejected'),
  order: OrderWire,
  submitted_at: Boundary.StampWire,
  decided_at: Boundary.StampWire,
  reason: ReasonWire,
})
export type RejectedWire = typeof RejectedWire.Type

export const Rejected = Schema.TaggedStruct('Rejected', {
  order: Order,
  submitted_at: Schema.toType(Boundary.U64),
  decided_at: Schema.toType(Boundary.U64),
  reason: Reason,
})
export type Rejected = typeof Rejected.Type

const RejectedFields = Schema.TaggedStruct('Rejected', {
  order: OrderCodec,
  submitted_at: Boundary.U64FromStamp,
  decided_at: Boundary.U64FromStamp,
  reason: ReasonCodec,
})

export type RejectedCodec = Schema.Codec<Rejected, RejectedWire>
export const RejectedCodec: RejectedCodec = RejectedWire.pipe(
  Schema.decodeTo(
    RejectedFields,
    SchemaTransformation.transform({
      decode: (wire) => ({
        _tag: 'Rejected',
        order: wire.order,
        submitted_at: wire.submitted_at,
        decided_at: wire.decided_at,
        reason: wire.reason,
      }),
      encode: (value) => ({
        $: 'Rejected',
        order: value.order,
        submitted_at: value.submitted_at,
        decided_at: value.decided_at,
        reason: value.reason,
      }),
    }),
  ),
)

const FailWire = Schema.Struct({ $: Schema.Literal('Fail'), error: CellErrorCodec })
const FailOutcome = Schema.TaggedStruct('Fail', { error: CellError })
const FailCodec = FailWire.pipe(
  Schema.decodeTo(
    FailOutcome,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'Fail', error: wire.error }),
      encode: (value) => ({ $: 'Fail', error: value.error }),
    }),
  ),
)

const SubmitDoneWire = Schema.Struct({ $: Schema.Literal('Done'), value: SubmittedCodec })
const SubmitDoneOutcome = Schema.TaggedStruct('Done', { value: Submitted })
const SubmitDoneCodec = SubmitDoneWire.pipe(
  Schema.decodeTo(
    SubmitDoneOutcome,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'Done', value: wire.value }),
      encode: (value) => ({ $: 'Done', value: value.value }),
    }),
  ),
)

const ApproveDoneWire = Schema.Struct({ $: Schema.Literal('Done'), value: ApprovedCodec })
const ApproveDoneOutcome = Schema.TaggedStruct('Done', { value: Approved })
const ApproveDoneCodec = ApproveDoneWire.pipe(
  Schema.decodeTo(
    ApproveDoneOutcome,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'Done', value: wire.value }),
      encode: (value) => ({ $: 'Done', value: value.value }),
    }),
  ),
)

const RejectDoneWire = Schema.Struct({ $: Schema.Literal('Done'), value: RejectedCodec })
const RejectDoneOutcome = Schema.TaggedStruct('Done', { value: Rejected })
const RejectDoneCodec = RejectDoneWire.pipe(
  Schema.decodeTo(
    RejectDoneOutcome,
    SchemaTransformation.transform({
      decode: (wire) => ({ _tag: 'Done', value: wire.value }),
      encode: (value) => ({ $: 'Done', value: value.value }),
    }),
  ),
)

export const SubmitOutcome = Schema.Union([FailCodec, SubmitDoneCodec])
export const ApproveOutcome = Schema.Union([FailCodec, ApproveDoneCodec])
export const RejectOutcome = Schema.Union([FailCodec, RejectDoneCodec])

const instrumented = { [Workflow.InstrumentationBrand]: {} }

export const SubmitCommand = Object.assign(
  Schema.Struct({ order: OrderCodec, stamp: Boundary.U64FromStamp }),
  instrumented,
)
export type SubmitCommand = typeof SubmitCommand.Type

export const ApproveCommand = Object.assign(
  Schema.Struct({ order: OrderCodec, total: Boundary.U32, at: Boundary.U64FromStamp, stamp: Boundary.U64FromStamp }),
  instrumented,
)
export type ApproveCommand = typeof ApproveCommand.Type

export const RejectCommand = Object.assign(
  Schema.Struct({
    order: OrderCodec,
    total: Boundary.U32,
    at: Boundary.U64FromStamp,
    stamp: Boundary.U64FromStamp,
    reason: ReasonCodec,
  }),
  instrumented,
)
export type RejectCommand = typeof RejectCommand.Type
