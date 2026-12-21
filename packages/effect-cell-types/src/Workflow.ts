import type { Result } from 'effect/Result'
import type * as Schema from 'effect/Schema'

export const WorkflowTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/Workflow')
export type WorkflowTypeId = typeof WorkflowTypeId

export const WorkflowSchemasKey: unique symbol = Symbol.for('@systemfsoftware/effect-cell-types/WorkflowSchemas')
export type WorkflowSchemasKey = typeof WorkflowSchemasKey

export type CommandSchema = Schema.Constraint

export type DecisionSchema = Schema.Constraint

/**
 * The three schemas a workflow declares — the command it receives, the decision it publishes
 * and the error it refuses with — beside the raw call stack `make` was called on. This is what
 * {@link WorkflowBrand} carries and what the sandwich derives its decode and encode steps from;
 * the runner's renderer resolves the author's decide site from that stack.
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

export interface UninhabitedDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_IS_NEVER__:
    'this workflow can never succeed; give it a decision variant it can return'
}

export interface UntaggedError {
  readonly __WORKFLOW_ERROR_CHANNEL_CARRIES_NO_TAG__:
    'this error carries no _tag the consumer can dispatch on; declare it as an S.TaggedError'
}

export interface SingleVariantDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_HAS_ONE_VARIANT__:
    'this workflow decides one outcome, which is not a decision; add the variant it chooses between, or fold the function into its owning module'
}

export interface UntaggedDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_CARRIES_NO_TAG__:
    'a decision variant carries no _tag the consumer can dispatch on; declare the variants as S.TaggedClass instances'
}

export interface ErrorClassDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_CARRIES_AN_ERROR_CLASS__:
    'a decision variant is an S.TaggedError, an error class on the success channel; declare it as an S.TaggedClass outcome or move it to the error schema'
}

export interface UnsharedTypeId {
  readonly __WORKFLOW_DECISION_VARIANTS_DO_NOT_SHARE_A_TYPE_ID__:
    'the decision variants must share one TypeId — a Symbol.for family brand on each variant class'
}

type Top<A = unknown> = A

type AtLeastTwoDistinct<T, U = T> = U extends U ? [T] extends [U] ? false : true : never

type TaggedMembers<D> = D extends D ? '_tag' extends keyof D ? [D['_tag']] extends [string] ? true : false : false
  : never

type MutuallyAssignable<A, B> = [A] extends [B] ? [B] extends [A] ? true : false : false

type BrandSlotIsTheGeneralSymbol<D, K extends PropertyKey> = D extends D
  ? K extends keyof D ? MutuallyAssignable<D[K], symbol> : false
  : never

type SharedTypeId<D> = [
  {
    [K in keyof D]: [K] extends [symbol] ? ([BrandSlotIsTheGeneralSymbol<D, K>] extends [true] ? K : never) : never
  }[keyof D],
] extends [never] ? UnsharedTypeId : Top

/**
 * A member with no `_tag` is not dispatchable. `TaggedMembers` widens to the boolean literal
 * `false` when no member carries a tag, so the check reads `false extends` rather than
 * `boolean extends` — the latter let a bare `boolean` decision through, because `boolean` is
 * not assignable to `false`.
 */
type TaggedVariants<D> = false extends TaggedMembers<D> ? UntaggedDecision : Top

/**
 * A member assignable to `Error` is an `S.TaggedError` instance; `S.TaggedClass` instances are
 * not. Detected per member so one refusal anywhere in the union refuses the whole decision.
 */
type ErrorClassMembers<D> = D extends D ? [D] extends [Error] ? true : false : never

type NoErrorClassDecision<D> = true extends ErrorClassMembers<D> ? ErrorClassDecision : Top

type DispatchableTag<E> = '_tag' extends keyof E ? [E['_tag']] extends [string] ? Top : UntaggedError
  : UntaggedError

type ErrorLaw<E> = [E] extends [never] ? Top : DispatchableTag<E>

type ExclusiveOutcomes<D, E> = AtLeastTwoDistinct<D | E> extends false ? SingleVariantDecision : Top

type ExclusiveDecisionLaw<D, E> =
  & ExclusiveOutcomes<D, E>
  & TaggedVariants<D>
  & SharedTypeId<D>
  & NoErrorClassDecision<D>

type EventListLaw<Element> = TaggedVariants<Element> & SharedTypeId<Element> & NoErrorClassDecision<Element>

type DecisionLaw<D, E> = [D] extends [ReadonlyArray<infer Element>] ? EventListLaw<Element>
  : ExclusiveDecisionLaw<D, E>

export type Inhabited<Decision, DecisionError> = [Decision] extends [never] ? UninhabitedDecision
  : DecisionLaw<Decision, DecisionError> & ErrorLaw<DecisionError>

export type Workflow<Command, Decision, DecisionError> = [Decision] extends [never] ? UninhabitedDecision
  : {
    readonly decide: (command: Command) => Result<Decision, DecisionError>
  } & WorkflowBrand

/**
 * What {@link make} publishes: the branded decision object plus the three schemas it declares.
 * Machine construction uses those schemas to decode inputs and validate directive outcomes.
 */
export interface MadeWorkflow<
  Command extends CommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
> extends WorkflowBrand<Command, Decision, Error> {
  readonly decide: (command: Command['Type']) => Result<Decision['Type'], Error['Type']>
}

export const make = <
  Command extends CommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
>(
  options: {
    readonly command: Command
    readonly decision: Decision
    readonly error: Error
    readonly decide: (command: Command['Type']) =>
      & Result<Decision['Type'], Error['Type']>
      & Inhabited<Decision['Type'], Error['Type']>
  },
): MadeWorkflow<Command, Decision, Error> => {
  const { command, decision, error, decide } = options
  return {
    [WorkflowTypeId]: WorkflowTypeId,
    [WorkflowSchemasKey]: { command, decision, error, decideStacktrace: String(new Error().stack) },
    decide: (input: Command['Type']) => decide(input),
  }
}
