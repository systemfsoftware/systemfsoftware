import type { PropertyOnly } from '@systemfsoftware/testing-brand'
import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import { isSuccess } from 'effect/Result'
import type { Result } from 'effect/Result'
import type * as Schema from 'effect/Schema'
import type { Span } from 'effect/Tracer'
import { InstrumentationBrand, WorkflowTypeId } from '../WorkflowBrand.js'
import type { InstrumentationMap } from '../WorkflowBrand.js'
import { openWorkflow } from './open-workflow.js'

/**
 * The labels each class of a decision or error schema declares, under the `_tag` its instances carry.
 *
 * @internal
 */
export type LabelsByTag = ReadonlyMap<string, InstrumentationMap>

type WorkflowSummary = {
  readonly name: string
  readonly command: Schema.Constraint
  // `make` always sets it. Optional because the public `WorkflowSchemas` type does not declare it.
  readonly labels?: { readonly success: LabelsByTag; readonly failure: LabelsByTag }
}

/** @internal */
export type TracedWorkflow<Command, Decision, Error> = PropertyOnly<
  ((command: Command) => Result<Decision, Error>) & { readonly [WorkflowTypeId]: WorkflowSummary }
>

/** @internal */
export interface TracedDecider {
  <Command, Decision, Error>(
    workflow: TracedWorkflow<Command, Decision, Error>,
    command: Command,
  ): Effect.Effect<Result<Decision, Error>>
  <Command, Decision, Error>(
    command: Command,
  ): (workflow: TracedWorkflow<Command, Decision, Error>) => Effect.Effect<Result<Decision, Error>>
}

type Reflected = string | number | boolean | bigint | symbol | object | null | undefined
/** @internal */
export type ReflectedRecord = Readonly<Record<PropertyKey, Reflected>>

const MAX_RECORDED_RUNS = 8

const runsBySpan = new WeakMap<Span, Map<string, number>>()

/** @internal */
export const isRecord = (value: unknown): value is ReflectedRecord =>
  (typeof value === 'object' || typeof value === 'function') && value !== null

const isInstrumentationMap = (value: unknown): value is InstrumentationMap =>
  isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')

const entriesOf = (map: InstrumentationMap): ReadonlyArray<readonly [string, string]> => Object.entries(map)

/** @internal */
export const brandMapOf = <Holder>(holder: Holder): InstrumentationMap => {
  if (!isRecord(holder)) return {}
  const declared = holder[InstrumentationBrand]
  return isInstrumentationMap(declared) ? declared : {}
}

const tagIfPresent = <Value>(value: Value): string | undefined => {
  if (!isRecord(value)) return undefined
  const tag = value['_tag']
  return typeof tag === 'string' ? tag : undefined
}

const outcomeOf = <Value>(value: Value): string =>
  Array.isArray(value) ? `list:${value.length}` : tagIfPresent(value) ?? ''

const fieldsOf = <SchemaValue>(schema: SchemaValue): ReadonlyArray<string> => {
  if (!isRecord(schema)) return []
  const fields = schema['fields']
  return isRecord(fields) ? Object.keys(fields) : []
}

const memberTagsOf = <Command>(
  command: Command,
  fields: ReadonlyArray<string>,
): Readonly<Record<string, string>> => {
  if (!isRecord(command)) return {}
  return Object.fromEntries(
    fields
      .filter((field) => field !== '_tag')
      .flatMap((field) => {
        const tag = tagIfPresent(command[field])
        return tag === undefined ? [] : [[field, tag] as const]
      }),
  )
}

const mappedAttributesOf = <Value>(
  entries: ReadonlyArray<readonly [string, string]>,
  value: Value,
): Readonly<Record<string, Reflected>> => {
  if (!isRecord(value)) return {}
  return Object.fromEntries(entries.map(([field, attribute]) => [attribute, value[field]] as const))
}

const workflowKey = (name: string, ordinal: number, field: string): string =>
  ordinal === 1 ? `workflow.${name}.${field}` : `workflow.${name}.${ordinal}.${field}`

const nextOrdinal = (span: Span, name: string): number => {
  const existing = runsBySpan.get(span)
  const counts = existing ?? new Map<string, number>()
  if (existing === undefined) runsBySpan.set(span, counts)
  const ordinal = (counts.get(name) ?? 0) + 1
  counts.set(name, ordinal)
  return ordinal
}

const attributesOf = <Command, Decision, Error>(
  schemas: WorkflowSummary,
  command: Command,
  outcome: Result<Decision, Error>,
  ordinal: number,
): Readonly<Record<string, Reflected>> => {
  const name = schemas.name
  const commandTag = tagIfPresent(command)
  const outcomeValue = isSuccess(outcome) ? outcome.success : outcome.failure
  const resultClass = isSuccess(outcome) ? 'success' : 'failure'
  const outcomeText = outcomeOf(outcomeValue)
  // Labels come from the declared class that shares the outcome's `_tag`, so a copy of an instance keeps them.
  const outcomeLabels = schemas.labels?.[resultClass].get(outcomeText) ?? {}
  // Label keys are never numbered, so a later run writing them would replace the first run's values.
  const writesLabels = ordinal === 1
  return {
    ...writesLabels ? mappedAttributesOf(entriesOf(brandMapOf(schemas.command)), command) : {},
    ...commandTag === undefined ? {} : { [workflowKey(name, ordinal, 'command_tag')]: commandTag },
    [workflowKey(name, ordinal, 'member_tags')]: memberTagsOf(command, fieldsOf(schemas.command)),
    [workflowKey(name, ordinal, 'outcome')]: outcomeText,
    [workflowKey(name, ordinal, 'result_class')]: resultClass,
    ...writesLabels ? mappedAttributesOf(entriesOf(outcomeLabels), outcomeValue) : {},
  }
}

const annotateDecision = <Command, Decision, Error>(
  schemas: WorkflowSummary,
  command: Command,
  outcome: Result<Decision, Error>,
): Effect.Effect<void> =>
  Effect.gen(function*() {
    const span = yield* Effect.currentSpan.pipe(Effect.option)
    if (Option.isNone(span)) return
    const ordinal = nextOrdinal(span.value, schemas.name)
    if (ordinal > MAX_RECORDED_RUNS) {
      yield* Effect.annotateCurrentSpan({
        [`workflow.${schemas.name}.omitted`]: ordinal - MAX_RECORDED_RUNS,
      })
      return
    }
    yield* Effect.annotateCurrentSpan(attributesOf(schemas, command, outcome, ordinal))
  })

/**
 * Runs the pure decision and records its outcome and labelled fields on the
 * current operation span. It opens no span and never fails: the Result stays
 * the success value so both `Workflow.decide` and `Machine.work` read the same
 * recorded outcome.
 *
 * @internal
 */
export const decideWithTrace: TracedDecider = dual(
  2,
  <Command, Decision, Error>(
    workflow: TracedWorkflow<Command, Decision, Error>,
    command: Command,
  ): Effect.Effect<Result<Decision, Error>> =>
    Effect.suspend(() => {
      const run = openWorkflow(workflow)
      const outcome = run(command)
      return Effect.as(annotateDecision(run[WorkflowTypeId], command, outcome), outcome)
    }),
)
