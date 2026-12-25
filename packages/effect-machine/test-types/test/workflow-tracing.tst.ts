import { Workflow } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import { describe, expect, it } from 'tstyche'

import {
  BadCommandLabel,
  BadErrorLabel,
  BadOutcomeDecision,
  decideBadCommand,
  decideBadError,
  decideBadOutcome,
  decideGoodCommand,
  GoodCommand,
  GoodDecision,
  goodInstrumentedWorkflow,
  GoodOutcome,
  GoodRefusal,
  OtherOutcome,
} from '../__fixtures__/instrumentation.fixture.js'

describe('the required workflow name', () => {
  it('Should_RefuseAWorkflow_When_TheNameIsMissing', () => {
    expect(Workflow.make).type.not.toBeCallableWith({
      command: GoodCommand,
      decision: GoodDecision,
      error: GoodRefusal,
      decide: decideGoodCommand,
    })
  })
})

describe('the labelled fields a schema declares', () => {
  it('Should_RefuseACommandLabel_When_TheFieldIsNotOnTheCommand', () => {
    expect(Workflow.make({
      name: 'test.bad_command',
      command: BadCommandLabel,
      decision: GoodDecision,
      error: GoodRefusal,
      decide: decideBadCommand,
    })).type.toRaiseError(
      /missing.*is named in \[Workflow\.InstrumentationBrand\] but is not a field of its schema; add the field to the schema or remove the label/,
    )
  })

  it('Should_RefuseAnOutcomeLabel_When_TheFieldIsNotOnThatOutcome', () => {
    expect(Workflow.make({
      name: 'test.bad_outcome',
      command: GoodCommand,
      decision: BadOutcomeDecision,
      error: GoodRefusal,
      decide: decideBadOutcome,
    })).type.toRaiseError(
      /missing.*is named in \[Workflow\.InstrumentationBrand\] but is not a field of its schema; add the field to the schema or remove the label/,
    )
  })

  it('Should_RefuseAnErrorLabel_When_TheFieldIsNotOnThatError', () => {
    expect(Workflow.make({
      name: 'test.bad_error',
      command: GoodCommand,
      decision: GoodDecision,
      error: BadErrorLabel,
      decide: decideBadError,
    })).type.toRaiseError(
      /missing.*is named in \[Workflow\.InstrumentationBrand\] but is not a field of its schema; add the field to the schema or remove the label/,
    )
  })
})

describe('the channels Workflow.decide keeps', () => {
  it('Should_KeepTheDecisionAndErrorTypes_When_TheWorkflowIsCalled', () => {
    expect(Workflow.decide(goodInstrumentedWorkflow, GoodCommand.make({ quantity: 2, note: 'n' }))).type.toBe<
      Effect.Effect<GoodOutcome | OtherOutcome, GoodRefusal, never>
    >()
  })

  it('Should_RefuseACommand_When_ItIsNotTheWorkflowsCommand', () => {
    expect(Workflow.decide).type.not.toBeCallableWith(goodInstrumentedWorkflow, { quantity: 2, note: 'n' })
  })
})
