import { Workflow } from '@systemfsoftware/effect-cell-types'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

const PlainCommand = Schema.Struct({ value: Schema.Finite })
const PlainDecision = Schema.Struct({ ok: Schema.Boolean })
const PlainError = Schema.TaggedStruct('Refused', { reason: Schema.String })

const plainWorkflow = Workflow.make({
  command: PlainCommand,
  decision: PlainDecision,
  error: PlainError,
  decide: (command) =>
    command.value >= 0 ? Result.succeed({ ok: true }) : Result.fail(PlainError.make({ reason: 'negative' })),
})

const singleOutcome = Workflow.make({
  command: PlainCommand,
  decision: PlainDecision,
  error: Schema.Never,
  decide: () => Result.succeed({ ok: true }),
})

describe('the narrowed Workflow.make contract', () => {
  it('Should_PublishABrandedDecisionObject_When_GivenOrdinarySchemas', () => {
    expect(plainWorkflow).type.toHaveProperty('decide')
    expect(plainWorkflow.decide).type.toBe<
      (
        command: { readonly value: number },
      ) => Result.Result<{ readonly ok: boolean }, Schema.Schema.Type<typeof PlainError>>
    >()
    expect(singleOutcome).type.toHaveProperty('decide')
    expect(singleOutcome.decide).type.toBe<
      (command: { readonly value: number }) => Result.Result<{ readonly ok: boolean }, never>
    >()
  })

  it('Should_ExposeTheDeclaredSchemas_When_InspectedThroughTheWorkflowBrand', () => {
    const schemas = plainWorkflow[Workflow.WorkflowSchemasKey]
    expect(schemas.command).type.toBe<typeof PlainCommand>()
    expect(schemas.decision).type.toBe<typeof PlainDecision>()
    expect(schemas.error).type.toBe<typeof PlainError>()
  })

  it('Should_RefuseAMissingDecisionCallback_When_ConstructingAWorkflow', () => {
    expect(Workflow.make).type.not.toBeCallableWith({
      command: PlainCommand,
      decision: PlainDecision,
      error: PlainError,
    })
  })

  it('Should_AcceptAWorkflowObject_When_ASandwichDecisionSlotIsGiven', () => {
    expect<Workflow.Workflow<{ readonly value: number }, { readonly ok: boolean }, { readonly reason: string }>>().type
      .toBe<Workflow.Workflow<{ readonly value: number }, { readonly ok: boolean }, { readonly reason: string }>>()
    expect(plainWorkflow[Workflow.WorkflowTypeId]).type.toBe<typeof Workflow.WorkflowTypeId>()
  })
})
