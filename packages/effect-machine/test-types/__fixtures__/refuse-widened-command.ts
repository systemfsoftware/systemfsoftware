import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { TaggedCmd } from './accept-tagged-command.js'
import { CommandRefused } from './Command.fixture.js'

/**
 * The no-leak proof. A decider may widen its own parameter to a supertype —
 * ordinary contravariance — and the published command channel must still be the
 * class, not `unknown`. This was the bypass most likely to reopen the original
 * hole, so the type test asserts the resulting channel rather than merely
 * accepting the call.
 */
const WidenedDecisionTypeId: unique symbol = Symbol.for(
  '@systemfsoftware/effect-machine/test-types/WidenedCommand/Decision',
)
type WidenedDecisionTypeId = typeof WidenedDecisionTypeId

export class WidenedOne extends S.TaggedClass<WidenedOne, { readonly brand: unique symbol }>()('WidenedOne', {
  value: S.Int,
}) {
  readonly [WidenedDecisionTypeId] = WidenedDecisionTypeId
}

export class WidenedTwo extends S.TaggedClass<WidenedTwo, { readonly brand: unique symbol }>()('WidenedTwo', {
  reason: S.String,
}) {
  readonly [WidenedDecisionTypeId] = WidenedDecisionTypeId
}

export const WidenedDecision = S.Union([WidenedOne, WidenedTwo])

export const refuseWidenedCommand = Workflow.make({
  name: 'test.refuse_widened_command',
  command: TaggedCmd,
  decision: WidenedDecision,
  error: CommandRefused,
  decide: (
    command: Machine.Tagged & { readonly value: number },
  ): Result.Result<WidenedOne | WidenedTwo, CommandRefused> =>
    Match.value(command.value === 0).pipe(
      Match.when(true, () => Result.succeed(WidenedTwo.make({ reason: 'zero' }))),
      Match.when(false, () => Result.succeed(WidenedOne.make({ value: 0 }))),
      Match.exhaustive,
    ),
})
