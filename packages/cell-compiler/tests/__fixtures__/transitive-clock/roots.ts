import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'
import { readClock } from './barrel.js'

export const settleRemoteRead = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> =>
    Result.succeed(FirstDecision.make({ value: `${command.value}:${readClock()}` })),
})
