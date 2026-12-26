import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import type { Result } from 'effect/Result'
import { decideWithTrace } from './internal/decision-trace.js'
import { WorkflowTypeId } from './WorkflowBrand.js'
import type { WorkflowBrand } from './WorkflowBrand.js'

export type { WorkflowBrand, WorkflowSummary } from './WorkflowBrand.js'

type TagsOf<Value> = Value extends { readonly _tag: infer Tag extends string } ? Tag : never

type DataField<Value, Field extends keyof Value> = Field extends '_tag' ? never
  : Value[Field] extends (...args: never[]) => Top ? never
  : Field

/** The attribute key each labelled field is recorded under. */
export type FieldLabels<Value> = { readonly [Field in keyof Value & string as DataField<Value, Field>]?: string }

export interface ListAnswerLabels {
  readonly __WORKFLOW_LIST_ANSWER_RECORDS_NO_LABELS__:
    'a list answer records no labelled fields; move the label to the command, or return one summary variant'
}

type AnswerLabels<Answer> = [Answer] extends [never] ? object
  : [Answer] extends [ReadonlyArray<Top>] ? ListAnswerLabels
  : { readonly [Tag in TagsOf<Answer>]?: FieldLabels<Extract<Answer, { readonly _tag: Tag }>> }

/**
 * The fields recorded on the operation span: the command's by field name, and each outcome's under its `_tag`.
 */
export interface Labels<Command, Decision, DecisionError> {
  readonly command?: FieldLabels<Command>
  readonly decision?: AnswerLabels<Decision>
  readonly error?: AnswerLabels<DecisionError>
}

export interface UninhabitedDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_IS_NEVER__:
    'this workflow can never succeed; give it a decision variant it can return'
}

export interface UntaggedError {
  readonly __WORKFLOW_ERROR_CHANNEL_CARRIES_NO_TAG__:
    'this error carries no _tag the consumer can dispatch on; declare it with Data.TaggedError'
}

export interface SingleVariantDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_HAS_ONE_VARIANT__:
    'this workflow decides one outcome, which is not a decision; add the variant it chooses between, or fold the function into its owning module'
}

export interface UntaggedDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_CARRIES_NO_TAG__:
    'a decision variant carries no _tag the consumer can dispatch on; declare the variants with Data.TaggedEnum'
}

export interface ErrorClassDecision {
  readonly __WORKFLOW_DECISION_CHANNEL_CARRIES_AN_ERROR_CLASS__:
    'a decision variant is an error class on the success channel; declare it with Data.TaggedEnum, or return it with Result.fail'
}

type Top<A = unknown> = A

type AtLeastTwoDistinct<T, U = T> = U extends U ? [T] extends [U] ? false : true : never

type HasLiteralTag<Member> = '_tag' extends keyof Member
  ? string extends keyof Member | Member['_tag'] ? false : [Member['_tag']] extends [string] ? true : false
  : false

type TaggedMembers<D> = D extends D ? HasLiteralTag<D> : never

/**
 * A member with no `_tag` is not dispatchable. `TaggedMembers` widens to the boolean literal
 * `false` when no member carries a tag, so the check reads `false extends` rather than
 * `boolean extends` — the latter let a bare `boolean` decision through, because `boolean` is
 * not assignable to `false`.
 */
type TaggedVariants<D> = false extends TaggedMembers<D> ? UntaggedDecision : Top

/**
 * A member assignable to `Error` belongs on the error channel. Detected per member so one refusal
 * anywhere in the union refuses the whole decision.
 */
type ErrorClassMembers<D> = D extends D ? [D] extends [Error] ? true : false : never

type NoErrorClassDecision<D> = true extends ErrorClassMembers<D> ? ErrorClassDecision : Top

type ErrorLaw<E> = false extends TaggedMembers<E> ? UntaggedError : Top

type ExclusiveOutcomes<D, E> = AtLeastTwoDistinct<D | E> extends false ? SingleVariantDecision : Top

type ExclusiveDecisionLaw<D, E> =
  & ExclusiveOutcomes<D, E>
  & TaggedVariants<D>
  & NoErrorClassDecision<D>

type EventListLaw<Element> = TaggedVariants<Element> & NoErrorClassDecision<Element>

type DecisionLaw<D, E> = [D] extends [ReadonlyArray<infer Element>] ? EventListLaw<Element>
  : ExclusiveDecisionLaw<D, E>

export type Inhabited<Decision, DecisionError> = [Decision] extends [never] ? UninhabitedDecision
  : DecisionLaw<Decision, DecisionError> & ErrorLaw<DecisionError>

/** A decision: a pure function from a command to one of its outcomes, or to a typed error. Only {@link make} mints one. */
export interface Workflow<Command, Decision, DecisionError> {
  readonly decide: ((command: Command) => Result<Decision, DecisionError>) & WorkflowBrand['decide']
}

export const make = <Command, Decision, DecisionError = never>(
  options: {
    readonly name: string
    readonly labels?: Labels<Command, Decision, DecisionError>
    readonly decide: (command: Command) =>
      & Result<Decision, DecisionError>
      & Inhabited<Decision, DecisionError>
  },
): Workflow<Command, Decision, DecisionError> => {
  const { name, labels = {}, decide } = options
  return {
    decide: Object.assign((command: Command) => decide(command), { [WorkflowTypeId]: { name, labels } }),
  }
}

/**
 * Runs a pure decision inside an Effect and records its outcome and labelled
 * fields on the current operation span. The decision's own success and error
 * types are kept, and no service is required. `.decide(command)` remains pure
 * and synchronous for tests and library internals.
 */
export const decide: {
  <Command, Decision, DecisionError>(
    workflow: Workflow<Command, Decision, DecisionError>,
    command: NoInfer<Command>,
  ): Effect.Effect<Decision, DecisionError>
  <Command>(
    command: Command,
  ): <Decision, DecisionError>(
    workflow: Workflow<Command, Decision, DecisionError>,
  ) => Effect.Effect<Decision, DecisionError>
} = dual(
  2,
  <Command, Decision, DecisionError>(
    workflow: Workflow<Command, Decision, DecisionError>,
    command: Command,
  ): Effect.Effect<Decision, DecisionError> =>
    Effect.flatMap(decideWithTrace(workflow, command), (outcome) => Effect.fromResult(outcome)),
)
