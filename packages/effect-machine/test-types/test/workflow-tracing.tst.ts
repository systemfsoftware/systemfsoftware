import { Workflow } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import { describe, expect, it } from 'tstyche'

import {
  BadCommandKey,
  BadCommandLabel,
  BadErrorLabel,
  BadOutcomeDecision,
  decideBadCommand,
  decideBadCommandKey,
  decideBadError,
  decideBadOutcome,
  decideGoodCommand,
  decideLabelledList,
  decideLabelledMutableList,
  decideLabelledNonEmptyList,
  decideLabelledTuple,
  decideUnlabelledList,
  GoodCommand,
  GoodDecision,
  goodInstrumentedWorkflow,
  GoodOutcome,
  GoodRefusal,
  LabelledList,
  LabelledMutableList,
  LabelledNonEmptyList,
  LabelledTuple,
  OtherOutcome,
  UnlabelledList,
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

  it('Should_RefuseACommandLabel_When_TheAttributeKeyIsNotLowercaseAndDotted', () => {
    expect(Workflow.make({
      name: 'test.bad_command_key',
      command: BadCommandKey,
      decision: GoodDecision,
      error: GoodRefusal,
      decide: decideBadCommandKey,
    })).type.toRaiseError(/Quantity.*is not an OpenTelemetry attribute key; use lowercase dot-separated segments/)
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

describe('the labels on the event classes of a list answer', () => {
  it('Should_RefuseTheWorkflow_When_AListOfEventsCarriesALabel', () => {
    expect(Workflow.make({
      name: 'test.labelled_list',
      command: GoodCommand,
      decision: LabelledList,
      error: GoodRefusal,
      decide: decideLabelledList,
    })).type.toRaiseError(
      /quantity.*is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant/,
    )
  })

  it('Should_RefuseTheWorkflow_When_ANonEmptyListOfEventsCarriesALabel', () => {
    expect(Workflow.make({
      name: 'test.labelled_non_empty_list',
      command: GoodCommand,
      decision: LabelledNonEmptyList,
      error: GoodRefusal,
      decide: decideLabelledNonEmptyList,
    })).type.toRaiseError(
      /quantity.*is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant/,
    )
  })

  it('Should_RefuseTheWorkflow_When_AMutableListOfEventsCarriesALabel', () => {
    expect(Workflow.make({
      name: 'test.labelled_mutable_list',
      command: GoodCommand,
      decision: LabelledMutableList,
      error: GoodRefusal,
      decide: decideLabelledMutableList,
    })).type.toRaiseError(
      /quantity.*is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant/,
    )
  })

  it('Should_RefuseTheWorkflow_When_ATupleOfEventsCarriesALabel', () => {
    expect(Workflow.make({
      name: 'test.labelled_tuple',
      command: GoodCommand,
      decision: LabelledTuple,
      error: GoodRefusal,
      decide: decideLabelledTuple,
    })).type.toRaiseError(
      /quantity.*is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant/,
    )
  })

  it('Should_AcceptTheWorkflow_When_NoEventClassInTheListCarriesALabel', () => {
    expect(Workflow.make({
      name: 'test.unlabelled_list',
      command: GoodCommand,
      decision: UnlabelledList,
      error: GoodRefusal,
      decide: decideUnlabelledList,
    })).type.not.toRaiseError()
  })

  it('Should_AcceptTheSameLabelledClasses_When_TheAnswerIsOneVariant', () => {
    expect(Workflow.make({
      name: 'test.labelled_variant',
      command: GoodCommand,
      decision: GoodDecision,
      error: GoodRefusal,
      decide: decideGoodCommand,
    })).type.not.toRaiseError()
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
