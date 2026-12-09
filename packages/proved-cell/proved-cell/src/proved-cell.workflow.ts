import { Workflow } from '@systemfsoftware/effect-cell-types'
import type { Result } from 'effect'

export interface ProvedCellOptions<
  Command extends Workflow.InstrumentedCommandSchema,
  Decision extends Workflow.DecisionSchema,
  Error extends Workflow.DecisionSchema,
> {
  readonly command: Command & Workflow.CheckCommandClass<Command>
  readonly decision: Decision
  readonly error: Error
  readonly core: (command: Command['Type']) => Result.Result<Decision['Type'], Error['Type']>
}

export const provedCell = <
  Command extends Workflow.InstrumentedCommandSchema,
  Decision extends Workflow.DecisionSchema,
  Error extends Workflow.DecisionSchema,
>(
  options: ProvedCellOptions<Command, Decision, Error>,
): Workflow.MadeWorkflow<Command, Decision, Error> =>
  Workflow.make<Command, Decision, Error>({
    command: options.command,
    decision: options.decision,
    error: options.error,
    decide: (command) => options.core(command),
  })
