import { Workflow } from '@systemfsoftware/effect-cell-types'
import { it } from '@systemfsoftware/vitest'
import { Result } from 'effect'
import {
  acceptTaggedCommand,
  Decision,
  DecisionOne,
  DecisionTwo,
  TaggedCmd,
} from './__fixtures__/accept-tagged-command.workflow.js'
import { admitDecodedCommand, Decoded, Malformed } from './__fixtures__/admit-decoded-command.workflow.js'
import { CommandRefused, StructCmd } from './__fixtures__/Command.fixture.js'

it('Should_ReturnTheFirstDecision_When_TheWorkflowAnswers', function*({ expect }) {
  yield* expect(acceptTaggedCommand.decide(TaggedCmd.make({ value: 4 }))).toEqual(
    Result.succeed(DecisionOne.make({ value: 4 })),
  )
})

it('Should_ReturnTheSecondDecision_When_TheWorkflowAnswers', function*({ expect }) {
  yield* expect(acceptTaggedCommand.decide(TaggedCmd.make({ value: 0 }))).toEqual(
    Result.succeed(DecisionTwo.make({ reason: 'zero' })),
  )
})

it('Should_ReturnTheTypedFailure_When_TheDecisionRefuses', function*({ expect }) {
  yield* expect(admitDecodedCommand.decide(Decoded.make({ length: -1 }))).toEqual(
    Result.fail(Malformed.make({ length: -1 })),
  )
})

it('Should_DecodeAPlainCommandSchema_When_TheWorkflowIsCalledDirectly', function*({ expect }) {
  const workflow = Workflow.make({
    command: StructCmd,
    decision: Decision,
    error: CommandRefused,
    decide: ({ value }) => Result.succeed(DecisionOne.make({ value })),
  })
  yield* expect(workflow.decide({ value: 8 })).toEqual(Result.succeed(DecisionOne.make({ value: 8 })))
})
