import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

export const staticBrand = {} as const
const Date = { now: (): number => 1 }

export const constructed = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> => {
    void staticBrand
    return Result.succeed(new FirstDecision({ value: `${command.value}:${Date.now()}` }))
  },
})

export const unrelatedShell = (): number => Date.now()
