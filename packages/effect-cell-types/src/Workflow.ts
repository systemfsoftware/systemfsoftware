import type { Result } from 'effect/Result'
import type * as Schema from 'effect/Schema'

export const WorkflowTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/Workflow')
export type WorkflowTypeId = typeof WorkflowTypeId

export const WorkflowSchemasKey: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/WorkflowSchemas')
export type WorkflowSchemasKey = typeof WorkflowSchemasKey

export const InstrumentationBrand: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/instrumentation')
export type InstrumentationBrand = typeof InstrumentationBrand

export type InstrumentationMap = { readonly [field: string]: string }

export type CommandSchema = Schema.Constraint

export type InstrumentedCommandSchema = CommandSchema & {
  readonly [InstrumentationBrand]: InstrumentationMap
}

export type DecisionSchema = Schema.Constraint

/**
 * The three schemas a workflow declares — the command it receives, the decision it publishes
 * and the error it refuses with — beside the raw call stack `make` was called on. This is what
 * {@link WorkflowBrand} carries and what the sandwich derives its decode and encode steps from.
 */
export interface WorkflowSchemas<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> {
  readonly command: Command
  readonly decision: Decision
  readonly error: Error
  readonly decideStacktrace: string
}

export interface WorkflowBrand<
  Command extends Schema.Constraint = Schema.Constraint,
  Decision extends Schema.Constraint = Schema.Constraint,
  Error extends Schema.Constraint = Schema.Constraint,
> {
  readonly [WorkflowTypeId]: WorkflowTypeId
  readonly [WorkflowSchemasKey]: WorkflowSchemas<Command, Decision, Error>
}

export interface Workflow<Command, Decision, DecisionError> {
  readonly [WorkflowTypeId]: WorkflowTypeId
  readonly decide: (command: Command) => Result<Decision, DecisionError>
}

/**
 * What {@link make} publishes: the callable decision plus the three schemas it declares.
 */
export interface MadeWorkflow<
  Command extends Schema.Constraint,
  Decision extends Schema.Constraint,
  Error extends Schema.Constraint,
  DecisionError extends Error['Type'] = Error['Type'],
> extends WorkflowBrand<Command, Decision, Error> {
  readonly decide: (command: Command['Type']) => Result<Decision['Type'], DecisionError>
}

type ErrorOf<Decide> = Decide extends (command: never) => Result<infer _Decision, infer Error> ? Error : never

function assertMadeWorkflow<
  Command extends Schema.Constraint,
  Decision extends Schema.Constraint,
  Error extends Schema.Constraint,
  DecisionError extends Error['Type'],
>(_value: object): asserts _value is MadeWorkflow<Command, Decision, Error, DecisionError> {}

export const make = <
  Command extends Schema.Constraint,
  Decision extends Schema.Constraint,
  Error extends Schema.Constraint,
  const Decide extends (command: Command['Type']) => Result<Decision['Type'], Error['Type']>,
>(
  options: {
    readonly command: Command
    readonly decision: Decision
    readonly error: Error
    readonly decide: Decide
  },
): MadeWorkflow<Command, Decision, Error, ErrorOf<Decide>> => {
  const { command, decision, error, decide } = options
  const made = {
    [WorkflowTypeId]: WorkflowTypeId,
    [WorkflowSchemasKey]: { command, decision, error, decideStacktrace: String(new Error().stack) },
    decide: (input: Command['Type']) => decide(input),
  }
  assertMadeWorkflow<Command, Decision, Error, ErrorOf<Decide>>(made)
  return made
}
