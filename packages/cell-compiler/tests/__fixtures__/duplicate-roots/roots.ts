import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

const decide = (command: TwoRootsCommand): Result.Result<FirstDecision, FirstDecisionError> =>
  Result.succeed(FirstDecision.make({ value: command.value }))

export const first = () => {
  const shared = Workflow.make({
    command: TwoRootsCommand,
    decision: FirstDecision,
    error: FirstDecisionError,
    decide,
  })
  return shared
}

export const second = () => {
  const shared = Workflow.make({
    command: TwoRootsCommand,
    decision: FirstDecision,
    error: FirstDecisionError,
    decide,
  })
  return shared
}
