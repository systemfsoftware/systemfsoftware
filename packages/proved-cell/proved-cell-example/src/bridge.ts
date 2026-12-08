import core from '#core'
import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { Proved } from '@systemfsoftware/proved-cell'
import { Effect, Match, Result, Schema } from 'effect'
import {
  ApproveCommand,
  Approved,
  ApproveOutcome,
  CellError,
  ConsWire,
  LineWire,
  Note,
  OrderCodec,
  ReasonCodec,
  ReasonWire,
  RejectCommand,
  Rejected,
  RejectOutcome,
  SubmitCommand,
  SubmitOutcome,
  Submitted,
} from './bridge.schema.js'

const decideSubmit = (command: SubmitCommand): Result.Result<Submitted, CellError> => {
  const wire = Result.getOrThrow(Schema.encodeResult(SubmitCommand)(command))
  const out = core.submit({ $: 'Drafted', order: wire.order }, wire.stamp)
  return Match.valueTags(Result.getOrThrow(Schema.decodeResult(SubmitOutcome)(out)), {
    Done: ({ value }) => Result.succeed(value),
    Fail: ({ error }) => Result.fail(error),
  })
}

const decideApprove = (command: ApproveCommand): Result.Result<Approved, CellError> => {
  const wire = Result.getOrThrow(Schema.encodeResult(ApproveCommand)(command))
  const out = core.approve({ $: 'Submitted', order: wire.order, total: wire.total, at: wire.at }, wire.stamp)
  return Match.valueTags(Result.getOrThrow(Schema.decodeResult(ApproveOutcome)(out)), {
    Done: ({ value }) => Result.succeed(value),
    Fail: ({ error }) => Result.fail(error),
  })
}

const decideReject = (command: RejectCommand): Result.Result<Rejected, CellError> => {
  const wire = Result.getOrThrow(Schema.encodeResult(RejectCommand)(command))
  const out = core.reject(
    { $: 'Submitted', order: wire.order, total: wire.total, at: wire.at },
    wire.stamp,
    wire.reason,
  )
  return Match.valueTags(Result.getOrThrow(Schema.decodeResult(RejectOutcome)(out)), {
    Done: ({ value }) => Result.succeed(value),
    Fail: ({ error }) => Result.fail(error),
  })
}

export const SubmitWorkflow: Workflow.MadeWorkflow<typeof SubmitCommand, typeof Submitted, typeof CellError> = Proved
  .provedCell({
    command: SubmitCommand,
    decision: Submitted,
    error: CellError,
    core: decideSubmit,
  })
export const ApproveWorkflow: Workflow.MadeWorkflow<typeof ApproveCommand, typeof Approved, typeof CellError> = Proved
  .provedCell({
    command: ApproveCommand,
    decision: Approved,
    error: CellError,
    core: decideApprove,
  })
export const RejectWorkflow: Workflow.MadeWorkflow<typeof RejectCommand, typeof Rejected, typeof CellError> = Proved
  .provedCell({
    command: RejectCommand,
    decision: Rejected,
    error: CellError,
    core: decideReject,
  })

export type SubmitEvent = typeof Submitted.Encoded | typeof CellError.Encoded | Sandwich.CommandRejected
export interface SubmitAdapters<I, RE, RR, A, WE, WR> {
  readonly read: (input: I) => Effect.Effect<typeof SubmitCommand.Encoded, RE, RR>
  readonly write: (event: SubmitEvent, raw: typeof SubmitCommand.Encoded) => Effect.Effect<A, WE, WR>
}
export const submit = <I, RE, RR, A, WE, WR>(adapters: SubmitAdapters<I, RE, RR, A, WE, WR>) =>
  Sandwich.named('proved-cell-example.submit')(adapters.read)
    .decide(SubmitWorkflow)
    .write({
      Submitted: (value, raw) => adapters.write(value, raw),
      CellError: (value, raw) => adapters.write(value, raw),
      CommandRejected: (value, raw) => adapters.write(value, raw),
    })

export type ApproveEvent = typeof Approved.Encoded | typeof CellError.Encoded | Sandwich.CommandRejected
export interface ApproveAdapters<I, RE, RR, A, WE, WR> {
  readonly read: (input: I) => Effect.Effect<typeof ApproveCommand.Encoded, RE, RR>
  readonly write: (event: ApproveEvent, raw: typeof ApproveCommand.Encoded) => Effect.Effect<A, WE, WR>
}
export const approve = <I, RE, RR, A, WE, WR>(adapters: ApproveAdapters<I, RE, RR, A, WE, WR>) =>
  Sandwich.named('proved-cell-example.approve')(adapters.read)
    .decide(ApproveWorkflow)
    .write({
      Approved: (value, raw) => adapters.write(value, raw),
      CellError: (value, raw) => adapters.write(value, raw),
      CommandRejected: (value, raw) => adapters.write(value, raw),
    })

export type RejectEvent = typeof Rejected.Encoded | typeof CellError.Encoded | Sandwich.CommandRejected
export interface RejectAdapters<I, RE, RR, A, WE, WR> {
  readonly read: (input: I) => Effect.Effect<typeof RejectCommand.Encoded, RE, RR>
  readonly write: (event: RejectEvent, raw: typeof RejectCommand.Encoded) => Effect.Effect<A, WE, WR>
}
export const reject = <I, RE, RR, A, WE, WR>(adapters: RejectAdapters<I, RE, RR, A, WE, WR>) =>
  Sandwich.named('proved-cell-example.reject')(adapters.read)
    .decide(RejectWorkflow)
    .write({
      Rejected: (value, raw) => adapters.write(value, raw),
      CellError: (value, raw) => adapters.write(value, raw),
      CommandRejected: (value, raw) => adapters.write(value, raw),
    })

if (import.meta.vitest !== void 0) {
  const { it } = await import('@systemfsoftware/vitest')
  const { Boundary } = await import('@systemfsoftware/proved-cell')
  const U32Value = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 4_294_967_295 })))
  const TinyId = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 3 })))
  const u32 = (n: number) => Result.getOrThrow(Schema.decodeResult(Boundary.U32)(n))
  const stamp = (hi: number, lo: number) => Result.getOrThrow(Boundary.stampToU64({ hi, lo }))
  const line = { sku: u32(5), qty: u32(1), unit: u32(1000) }
  const order = (id: number) => ({ id: u32(id), lines: [line], note: 'a' })
  const reason = (tag: ReasonWire['$']) => Result.getOrThrow(Schema.decodeResult(ReasonCodec)({ $: tag }))
  const lineWire: LineWire = { $: 'Line', sku: 5, qty: 1, unit: 1000 }
  const cons = (n: number): ConsWire => (n === 0 ? { $: 'Nil' } : { $: 'Con', head: lineWire, tail: cons(n - 1) })
  const NoteLen = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 80 })))
  const LineCount = Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 12 })))
  const fitsNote = (k: number): boolean => Result.isSuccess(Schema.decodeResult(Note)('😀'.repeat(k)))
  const fitsOrder = (n: number): boolean =>
    Result.isSuccess(Schema.decodeResult(OrderCodec)({ $: 'Order', id: 7, lines: cons(n), note: 'a' }))

  it.prop(
    '∀id_SubmitAccepts_=NonZeroId',
    {
      of: [TinyId],
      subject: decideSubmit,
      cover: { EmptyId: [(id: number) => id === 0, 0.05], NonEmptyId: [(id: number) => id > 0, 0.05] },
    },
    (decide, [id]) => {
      const result = decide({ order: order(id), stamp: stamp(0, 0) })
      return id === 0 ? Result.isFailure(result) : Result.isSuccess(result)
    },
  )

  it.prop(
    '∀at_ApproveRefuses_=StampBeforeSubmission',
    { of: [U32Value, U32Value], subject: decideApprove },
    (decide, [at, now]) => {
      const result = decide({ order: order(7), total: u32(1000), at: stamp(0, at), stamp: stamp(0, now) })
      return Result.isSuccess(result) === (now >= at)
    },
  )

  it.prop(
    '∀at_RejectRefuses_=StampBeforeSubmission',
    { of: [U32Value, U32Value], subject: decideReject },
    (decide, [at, now]) => {
      const result = decide({
        order: order(7),
        total: u32(1000),
        at: stamp(0, at),
        stamp: stamp(0, now),
        reason: reason('EmptyId'),
      })
      return Result.isSuccess(result) === (now >= at)
    },
  )
  it.prop(
    '∀k_NoteAccepts_=AstralWithinCodePoints',
    { of: [NoteLen], subject: fitsNote },
    (fits, [k]) => fits(k) === (k <= 64),
  )
  it.prop(
    '∀n_OrderRefuses_=OverEightLines',
    { of: [LineCount], subject: fitsOrder },
    (fits, [n]) => fits(n) === (n <= 8),
  )
}
