import type { PropertyOnly } from '@systemfsoftware/testing-brand'
import type * as Schema from 'effect/Schema'

export const WorkflowTypeId: unique symbol = Symbol('@systemfsoftware/effect-machine/Workflow')

/**
 * The class-side field-to-attribute map a command or outcome class declares.
 * Each labelled field is recorded under its declared attribute key.
 */
export const InstrumentationBrand: unique symbol = Symbol.for('@systemfsoftware/effect-machine/instrumentation')
export type InstrumentationBrand = typeof InstrumentationBrand
export type InstrumentationMap = Readonly<Record<string, string>>

/**
 * The schemas a workflow was declared with.
 */
export interface WorkflowSchemas<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> {
  readonly name: string
  readonly command: Command
  readonly decision: Decision
  readonly error: Error
}

/**
 * The brand sits on the decision function itself, and that function is closed: a workflow has no member that runs it.
 * `Workflow.decide` and `Machine.work` run it in a program, and a property names the workflow as its subject.
 */
export interface WorkflowBrand<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> extends PropertyOnly<{ readonly [WorkflowTypeId]: WorkflowSchemas<Command, Decision, Error> }> {}
