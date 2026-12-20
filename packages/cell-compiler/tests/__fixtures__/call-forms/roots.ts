import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

const decide = (command: TwoRootsCommand): Result.Result<FirstDecision, FirstDecisionError> =>
  Result.succeed(FirstDecision.make({ value: command.value }))

const input = {
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide,
}

export const bound = Workflow.make(input)

const aliasedMake = Workflow.make
export const variableAlias = aliasedMake(input)

const { make } = Workflow
export const destructured = make(input)

export const bracket = Workflow['make'](input)
export const satisfied = Workflow.make(input) satisfies typeof bound

export default (Workflow.make(input))
