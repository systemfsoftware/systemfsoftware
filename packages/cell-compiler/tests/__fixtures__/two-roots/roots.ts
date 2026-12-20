import { Schema } from 'effect'
import * as Result from 'effect/Result'
import { Workflow as CellWorkflow } from './workflow-barrel.js'

export class TwoRootsCommand
  extends Schema.TaggedClass<TwoRootsCommand, { readonly brand: unique symbol }>()('TwoRootsCommand', {
    value: Schema.String,
  })
{
  static readonly [CellWorkflow.InstrumentationBrand] = {} as const
}

const FirstDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/cell-compiler/FirstDecision')
type FirstDecisionTypeId = typeof FirstDecisionTypeId

export class FirstDecision
  extends Schema.TaggedClass<FirstDecision, { readonly brand: unique symbol }>()('FirstDecision', {
    value: Schema.String,
  })
{
  readonly [FirstDecisionTypeId] = FirstDecisionTypeId
}

export class FirstDecisionError
  extends Schema.TaggedError<FirstDecisionError, { readonly brand: unique symbol }>()('FirstDecisionError', {
    message: Schema.String,
  })
{
  readonly [FirstDecisionTypeId] = FirstDecisionTypeId
}

const SecondDecisionTypeId: unique symbol = Symbol.for('@systemfsoftware/cell-compiler/SecondDecision')
type SecondDecisionTypeId = typeof SecondDecisionTypeId

export class SecondDecision
  extends Schema.TaggedClass<SecondDecision, { readonly brand: unique symbol }>()('SecondDecision', {
    value: Schema.String,
  })
{
  readonly [SecondDecisionTypeId] = SecondDecisionTypeId
}

export class SecondDecisionError
  extends Schema.TaggedError<SecondDecisionError, { readonly brand: unique symbol }>()('SecondDecisionError', {
    message: Schema.String,
  })
{
  readonly [SecondDecisionTypeId] = SecondDecisionTypeId
}

const uppercase = (value: string): string => value.toUpperCase()

export const first = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(new FirstDecision({ value: uppercase(command.value) })),
})

export const second = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: SecondDecision,
  error: SecondDecisionError,
  decide: (command): Result.Result<SecondDecision, SecondDecisionError> =>
    Result.succeed(new SecondDecision({ value: command.value })),
})
