import * as Result from 'effect/Result'
import { FirstDecision, FirstDecisionError, SecondDecision, SecondDecisionError, TwoRootsCommand } from './schema.js'
import { Workflow as CellWorkflow } from './workflow-barrel.js'

const uppercase = (value: string): string => value.toUpperCase()

export const first = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(FirstDecision.make({ value: uppercase(command.value) })),
})

export const second = CellWorkflow.make({
  command: TwoRootsCommand,
  decision: SecondDecision,
  error: SecondDecisionError,
  decide: (command): Result.Result<SecondDecision, SecondDecisionError> =>
    Result.succeed(SecondDecision.make({ value: command.value })),
})
