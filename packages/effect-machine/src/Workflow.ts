import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import type { Result } from 'effect/Result'
import type * as Schema from 'effect/Schema'
import * as SchemaAST from 'effect/SchemaAST'
import type { Top } from './Failure.js'
import { brandMapOf, decideWithTrace, isRecord } from './internal/decision-trace.js'
import type { LabelsByTag, ReflectedRecord } from './internal/decision-trace.js'
import { InstrumentationBrand, WorkflowTypeId } from './WorkflowBrand.js'
import type { InstrumentationMap, WorkflowBrand } from './WorkflowBrand.js'

export { InstrumentationBrand, WorkflowTypeId } from './WorkflowBrand.js'
export type { InstrumentationMap, WorkflowBrand, WorkflowSchemas } from './WorkflowBrand.js'

/**
 * What a workflow takes: a schema class with fields. Only a class has an `identifier`, so a struct or union is refused.
 */
export type CommandSchema = Schema.Constraint & {
  readonly identifier: string
  readonly fields: Schema.Struct.Fields
  readonly Type: object
  readonly DecodingServices: never
}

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

/** An attribute key is lowercase and has at least two dot-separated segments. */
type AttributeKeyIsOtel<Key extends string> = [Key] extends [Lowercase<Key>]
  ? [Key] extends [`${string}.${string}`] ? true : false
  : false

type BadAttributeKeys<Schema> = Schema extends {
  readonly [InstrumentationBrand]: infer Map extends InstrumentationMap
} ? { [Field in keyof Map]: AttributeKeyIsOtel<Map[Field]> extends true ? never : Map[Field] }[keyof Map]
  : never

type AttributeKeyRefusal<Key extends string> = {
  readonly [
    K in Key as `"${K}" is not an OpenTelemetry attribute key; use lowercase dot-separated segments like "app.order.id"`
  ]: never
}

type CommandFieldsGuard<Command> = [BadLabelledFields<Command>] extends [never]
  ? [BadAttributeKeys<Command>] extends [never] ? object : AttributeKeyRefusal<BadAttributeKeys<Command>>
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
 * `make` reads the same parts from the schema value, for a type that hides them.
 */
type ListedLabels<S> = S extends { readonly [InstrumentationBrand]: infer Map extends InstrumentationMap }
  ? keyof Map & string
  : S extends { readonly value: infer Element } ? ListedLabels<Element>
  : S extends { readonly members: infer Members extends ReadonlyArray<Top> } ? ListedLabels<Members[number]>
  : S extends { readonly elements: infer Elements extends ReadonlyArray<Top> } ? ListedLabels<Elements[number]>
  : S extends { readonly schema: infer Inner; readonly rest: infer Rest extends ReadonlyArray<Top> }
    ? ListedLabels<Inner> | ListedLabels<Rest[number]>
  : S extends { readonly schema: infer Inner } ? ListedLabels<Inner>
  : S extends { readonly to: infer To } ? ListedLabels<To>
  : never

type ListLabelMessage<Field extends string> =
  `"${Field}" is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant`

type ListLabelRefusal<Field extends string> = {
  readonly [K in Field as ListLabelMessage<K>]: never
}

const listLabelMessage = <Field extends string>(field: Field): ListLabelMessage<Field> =>
  `"${field}" is labelled on an event class of a list answer, which records no labelled fields; move the label to the command, or return one summary variant`

/** The keys under which a schema value holds other schemas on the way to its event classes. */
const SCHEMA_PARTS = ['value', 'members', 'elements', 'rest', 'schema', 'to'] as const

const isNeverSchema = ({ ast }: ReflectedRecord): boolean => SchemaAST.isAST(ast) && SchemaAST.isNever(ast)

const isArraySchema = ({ ast }: ReflectedRecord): boolean => SchemaAST.isAST(ast) && SchemaAST.isArrays(ast)

// `value` is followed only for an array: `Schema.Option` has one too, and its `_tag` is not its value's.
const isFollowed = (schema: ReflectedRecord, key: string): boolean => key !== 'value' || isArraySchema(schema)

// A class or struct is an event and shows its `fields`; any other schema is read through the schemas it holds.
const heldKeysOf = (schema: ReflectedRecord) =>
  'fields' in schema ? [] : SCHEMA_PARTS.filter((key) => key in schema).filter((key) => isFollowed(schema, key))

const eventsHeldBy = (schema: ReflectedRecord): ReadonlyArray<ReflectedRecord> => {
  const keys = heldKeysOf(schema)
  return keys.length === 0 ? [schema] : keys.flatMap((key) => schema[key]).flatMap((held) => eventsOf(held))
}

// `Never` holds no event.
const eventsUnder = (schema: ReflectedRecord) => isNeverSchema(schema) ? [] : eventsHeldBy(schema)

const eventsOf = <S>(schema: S): ReadonlyArray<ReflectedRecord> => isRecord(schema) ? eventsUnder(schema) : []

const partOf = <Value>(value: Value, key: string) => isRecord(value) ? value[key] : undefined

const stringIn = <Value>(value: Value): ReadonlyArray<string> => typeof value === 'string' ? [value] : []

const literalOf = (ast: SchemaAST.AST): ReadonlyArray<string> => SchemaAST.isLiteral(ast) ? stringIn(ast.literal) : []

const literalsOf = (ast: SchemaAST.AST): ReadonlyArray<string> =>
  SchemaAST.isUnion(ast) ? ast.types.flatMap(literalsOf) : literalOf(ast)

// The `_tag`s an event class's instances can carry. Only a schema that shows its `fields` has any.
const tagsOf = (event: ReflectedRecord): ReadonlyArray<string> => {
  const ast = partOf(partOf(event['fields'], '_tag'), 'ast')
  return SchemaAST.isAST(ast) ? literalsOf(ast) : []
}

const unreadableEventMessage = (name: string): string =>
  `workflow "${name}": make cannot read the class of an event in its answer, so that class's labels would be lost; list the class itself, not a schema that defers or rebuilds it (Schema.suspend, .annotate, .check)`

// Any other schema holds only an AST, which does not point back to the class that declares its labels.
const readEventsOf = <S>(name: string, schema: S): ReadonlyArray<ReflectedRecord> => {
  const events = eventsOf(schema)
  if (events.some((event) => tagsOf(event).length === 0)) throw new TypeError(unreadableEventMessage(name))
  return events
}

const sharedTagMessage = (name: string, tag: string): string =>
  `workflow "${name}": two classes in one of its answer schemas share the _tag "${tag}", so their labels cannot be told apart; give each class its own _tag`

const labelsByTagOf = (name: string, events: ReadonlyArray<ReflectedRecord>): LabelsByTag => {
  // A class listed twice is one variant.
  const entries = [...new Set(events)].flatMap((event) => tagsOf(event).map((tag) => [tag, brandMapOf(event)] as const))
  const tags = entries.map(([tag]) => tag)
  const shared = tags.find((tag, index) => tags.indexOf(tag) !== index)
  if (shared !== undefined) throw new TypeError(sharedTagMessage(name, shared))
  return new Map(entries)
}

const isUnionWithList = (ast: SchemaAST.AST): boolean => SchemaAST.isUnion(ast) && ast.types.some(isListAnswer)

const isListAnswer = (ast: SchemaAST.AST): boolean => SchemaAST.isArrays(ast) || isUnionWithList(ast)

const listedLabelsOf = (decision: DecisionSchema, events: ReadonlyArray<ReflectedRecord>): ReadonlyArray<string> =>
  isListAnswer(decision.ast) ? events.flatMap((event) => Object.keys(brandMapOf(event))) : []

const refuseListLabels = (decision: DecisionSchema, events: ReadonlyArray<ReflectedRecord>): void => {
  const [field] = listedLabelsOf(decision, events)
  if (field !== undefined) throw new TypeError(listLabelMessage(field))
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

export interface TwoEmptyOutcomes {
  readonly __WORKFLOW_DECISION_OUTCOMES_ARE_TWO_EMPTY_TAGS__:
    'two empty outcomes are a boolean: write a function that returns a boolean'
}

export interface OneEmptyOutcome {
  readonly __WORKFLOW_DECISION_ONE_OUTCOME_IS_EMPTY__:
    'one empty outcome of two is an Option: write a function that returns an Option'
}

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
 * A member assignable to `Error` is an `S.TaggedError` instance; `S.TaggedClass` instances are
 * not. Detected per member so one refusal anywhere in the union refuses the whole decision.
 */
type ErrorClassMembers<D> = D extends D ? [D] extends [Error] ? true : false : never

type NoErrorClassDecision<D> = true extends ErrorClassMembers<D> ? ErrorClassDecision : Top

type ErrorLaw<E> = false extends TaggedMembers<E> ? UntaggedError : Top

type ExclusiveOutcomes<D, E> = AtLeastTwoDistinct<D | E> extends false ? SingleVariantDecision : Top

type OwnFields<M> = Exclude<keyof M, '_tag' | 'brand' | symbol>

type HasThreeMembers<D, U = D, V = D, W = D> = U extends U
  ? V extends V ? W extends W ? [U] extends [V] ? false : [U] extends [W] ? false : [V] extends [W] ? false : true
    : never
  : never
  : never

type EmptyMembers<D> = D extends D ? [OwnFields<D>] extends [never] ? D : never : never

type EmptyOutcomesLaw<D, E> = [E] extends [never] ? false extends TaggedMembers<D> ? Top
  : true extends ErrorClassMembers<D> ? Top
  : false extends AtLeastTwoDistinct<D> ? Top
  : true extends HasThreeMembers<D> ? Top
  : [EmptyMembers<D>] extends [never] ? Top
  : [Exclude<D, EmptyMembers<D>>] extends [never] ? TwoEmptyOutcomes
  : OneEmptyOutcome
  : Top

type ExclusiveDecisionLaw<D, E> =
  & ExclusiveOutcomes<D, E>
  & TaggedVariants<D>
  & NoErrorClassDecision<D>
  & EmptyOutcomesLaw<D, E>

type EventListLaw<Element> = TaggedVariants<Element> & NoErrorClassDecision<Element>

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
  const decisionEvents = readEventsOf(name, decision)
  const errorEvents = readEventsOf(name, error)
  refuseListLabels(decision, decisionEvents)
  const labels = { success: labelsByTagOf(name, decisionEvents), failure: labelsByTagOf(name, errorEvents) }
  return {
    decide: Object.assign((input: Command['Type']) => decide(input), {
      [WorkflowTypeId]: { name, command, decision, error, labels },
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

export type {
  AtLeastTwoDistinct,
  AttributeKeyIsOtel,
  AttributeKeyRefusal,
  BadAttributeKeys,
  BadLabelledFields,
  BadOutcomeFields,
  CommandFieldsGuard,
  DecisionFieldsGuard,
  DecisionLaw,
  EmptyMembers,
  EmptyOutcomesLaw,
  ErrorClassMembers,
  ErrorLaw,
  EventListLaw,
  ExclusiveDecisionLaw,
  ExclusiveOutcomes,
  HasLiteralTag,
  HasThreeMembers,
  LabelledFieldRefusal,
  ListedLabels,
  ListLabelMessage,
  ListLabelRefusal,
  NoErrorClassDecision,
  OutcomeFieldsGuard,
  OutcomeMemberBadFields,
  OutcomeVariants,
  OwnFields,
  SchemaFieldNames,
  TaggedMembers,
  TaggedVariants,
}
