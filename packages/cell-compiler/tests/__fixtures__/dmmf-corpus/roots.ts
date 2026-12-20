import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'
import { readInput } from './helper.js'

export const suffixFree = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(FirstDecision.make({ value: readInput(command.value) })),
})
