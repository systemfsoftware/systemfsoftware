import core from '#core'
import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { Proved } from '@systemfsoftware/proved-cell'
import { Effect, Match, Result, Schema } from 'effect'
import {
  ApproveCommand,
  Approved,
  ApproveOutcome,
  CellError,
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
