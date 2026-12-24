import type * as Schema from 'effect/Schema'

export const WorkflowTypeId: unique symbol = Symbol('@systemfsoftware/effect-machine/Workflow')

/**
 * The schemas a workflow was declared with.
 */
export interface WorkflowSchemas<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> {
  readonly command: Command
  readonly decision: Decision
  readonly error: Error
}

/**
 * The brand sits on `decide` itself, so a copy with another function loses it.
 */
export interface WorkflowBrand<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> {
  readonly decide: { readonly [WorkflowTypeId]: WorkflowSchemas<Command, Decision, Error> }
}
