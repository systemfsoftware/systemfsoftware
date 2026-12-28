import { Workflow } from '@systemfsoftware/effect-machine'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as S from 'effect/Schema'

import { CommandRefused } from './Command.fixture.js'

const DecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/test-types/Decision')
type DecisionTypeId = typeof DecisionTypeId

export class TaggedCmd extends S.TaggedClass<TaggedCmd, { readonly brand: unique symbol }>()('TaggedCmd', {
  value: S.Int,
}) {
  static readonly [Workflow.InstrumentationBrand] = { value: 'app.test.value' } as const
}

export class DecisionOne extends S.TaggedClass<DecisionOne, { readonly brand: unique symbol }>()('DecisionOne', {
  value: S.Int,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
}

export class DecisionTwo extends S.TaggedClass<DecisionTwo, { readonly brand: unique symbol }>()('DecisionTwo', {
  reason: S.String,
}) {
  readonly [DecisionTypeId] = DecisionTypeId
}

export const Decision = S.Union([DecisionOne, DecisionTwo])

export const acceptTaggedCommand = Workflow.make({
  name: 'test.accept_tagged_command',
  command: TaggedCmd,
  decision: Decision,
  error: CommandRefused,
  decide: (command: TaggedCmd): Result.Result<DecisionOne | DecisionTwo, CommandRefused> =>
    Match.value(command.value === 0).pipe(
      Match.when(true, () => Result.succeed(DecisionTwo.make({ reason: 'zero' }))),
      Match.when(false, () => Result.succeed(DecisionOne.make({ value: command.value }))),
      Match.exhaustive,
    ),
})
