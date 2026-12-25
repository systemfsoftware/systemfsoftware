import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import type { Result } from 'effect/Result'
import type * as Schema from 'effect/Schema'
import { decideWithTrace } from './internal/decision-trace.js'
import { InstrumentationBrand, WorkflowTypeId } from './WorkflowBrand.js'
import type { InstrumentationMap, WorkflowBrand } from './WorkflowBrand.js'

export { InstrumentationBrand } from './WorkflowBrand.js'
export type { InstrumentationMap, WorkflowBrand, WorkflowSchemas } from './WorkflowBrand.js'

export type CommandSchema = Schema.Constraint & { readonly DecodingServices: never }

export type DecisionSchema = Schema.Constraint

type SchemaFieldNames<Schema> = Schema extends { readonly Type: infer T } ? keyof T & string : never

type BadLabelledFields<Schema> = Schema extends {
  readonly [InstrumentationBrand]: infer Map extends InstrumentationMap
} ? Exclude<keyof Map & string, SchemaFieldNames<Schema>>
  : never

type LabelledFieldRefusal<Field extends string> = {
  readonly [
    K
      in Field as `"${K}" is named in [Workflow.InstrumentationBrand] but is not a field of its schema; add the field to the schema or remove the label`
  ]: never
}

type CommandFieldsGuard<Command> = [BadLabelledFields<Command>] extends [never] ? object
  : LabelledFieldRefusal<BadLabelledFields<Command>>

type OutcomeVariants<Schema> = Schema extends
  { readonly members: infer Members extends ReadonlyArray<Schema.Constraint> } ? Members[number]
  : Schema

type OutcomeMemberBadFields<Variant> = Variant extends {
  readonly [InstrumentationBrand]: infer Map extends InstrumentationMap
} ? Exclude<keyof Map & string, SchemaFieldNames<Variant>>
  : never

type BadOutcomeFields<Schema> = OutcomeMemberBadFields<OutcomeVariants<Schema>>

type OutcomeFieldsGuard<Schema> = [BadOutcomeFields<Schema>] extends [never] ? object
  : LabelledFieldRefusal<BadOutcomeFields<Schema>>

/**
 * The fields labelled by the classes a list schema holds, found through the parts the schema's type exposes.
 *
 * shortcut: a list schema whose type hides those parts (`Schema.suspend`, or an annotation such as
 * `Schema.Schema<ReadonlyArray<Event>>`) passes, and its event labels are not recorded; refuse it inside `make` if one is needed.
 */
type ListedLabels<S> = S extends { readonly [InstrumentationBrand]: infer Map extends InstrumentationMap }
  ? keyof Map & string
  : S extends { readonly value: infer Element } ? ListedLabels<Element>
  : S extends { readonly members: infer Members extends ReadonlyArray<Top> } ? ListedLabels<Members[number]>
  : S extends { readonly elements: infer Elements extends ReadonlyArray<Top> } ? ListedLabels<Elements[number]>
  : S extends { readonly schema: infer Inner; readonly rest: infer Rest extends ReadonlyArray<Top> }
    ? ListedLabels<Inner> | ListedLabels<Rest[number]>
  : S extends { readonly schema: infer Inner } ? ListedLabels<Inner>
  : never

type ListLabelRefusal<Field extends string> = {
  readonly [
    K
      in Field as `"${K}" is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant`
  ]: never
}

type DecisionFieldsGuard<S> = S extends { readonly Type: ReadonlyArray<Top> }
  ? [ListedLabels<S>] extends [never] ? object : ListLabelRefusal<ListedLabels<S>>
  : OutcomeFieldsGuard<S>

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

type HasLiteralTag<Member> = '_tag' extends keyof Member
  ? string extends keyof Member | Member['_tag'] ? false : [Member['_tag']] extends [string] ? true : false
  : false

type TaggedMembers<D> = D extends D ? HasLiteralTag<D> : never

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

type ErrorLaw<E> = false extends TaggedMembers<E> ? UntaggedError : Top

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
 * What {@link make} publishes: the decision under `.decide`, branded with the schemas it was declared with.
 */
export interface MadeWorkflow<
  Command extends CommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
> extends WorkflowBrand<Command, Decision, Error> {
  readonly decide:
    & ((command: Command['Type']) => Result<Decision['Type'], Error['Type']>)
    & WorkflowBrand<Command, Decision, Error>['decide']
}

export const make = <
  Command extends CommandSchema,
  Decision extends DecisionSchema,
  Error extends DecisionSchema,
>(
  options: {
    readonly name: string
    readonly command: Command & CommandFieldsGuard<Command>
    readonly decision: Decision & DecisionFieldsGuard<Decision>
    readonly error: Error & OutcomeFieldsGuard<Error>
    readonly decide: (command: Command['Type']) =>
      & Result<Decision['Type'], Error['Type']>
      & Inhabited<Decision['Type'], Error['Type']>
  },
): MadeWorkflow<Command, Decision, Error> => {
  const { name, command, decision, error, decide } = options
  return {
    decide: Object.assign((input: Command['Type']) => decide(input), {
      [WorkflowTypeId]: { name, command, decision, error },
    }),
  }
}

/**
 * Runs a pure decision inside an Effect and records its outcome and labelled
 * fields on the current operation span. The decision's own success and error
 * types are kept, and no service is required. `.decide(command)` remains pure
 * and synchronous for tests and library internals.
 */
export const decide: {
  <
    Command extends CommandSchema,
    Decision extends DecisionSchema,
    Error extends DecisionSchema,
  >(
    workflow: MadeWorkflow<Command, Decision, Error>,
    command: Command['Type'],
  ): Effect.Effect<Decision['Type'], Error['Type']>
  <
    Command extends CommandSchema,
    Decision extends DecisionSchema,
    Error extends DecisionSchema,
  >(
    command: Command['Type'],
  ): (workflow: MadeWorkflow<Command, Decision, Error>) => Effect.Effect<Decision['Type'], Error['Type']>
} = dual(
  2,
  <
    Command extends CommandSchema,
    Decision extends DecisionSchema,
    Error extends DecisionSchema,
  >(
    workflow: MadeWorkflow<Command, Decision, Error>,
    command: Command['Type'],
  ): Effect.Effect<Decision['Type'], Error['Type']> =>
    Effect.flatMap(decideWithTrace(workflow, command), (outcome) => Effect.fromResult(outcome)),
)
