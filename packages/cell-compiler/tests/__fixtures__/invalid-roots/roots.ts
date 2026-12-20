import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/roots.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

export const bound = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(new FirstDecision({ value: command.value })),
})

export default Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(new FirstDecision({ value: command.value })),
})
