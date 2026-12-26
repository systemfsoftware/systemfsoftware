import * as Effect from 'effect/Effect'
import { dual } from 'effect/Function'
import * as Option from 'effect/Option'
import { isSuccess } from 'effect/Result'
import type { Result } from 'effect/Result'
import type { Span } from 'effect/Tracer'
import { WorkflowTypeId } from '../WorkflowBrand.js'
import type { WorkflowSummary } from '../WorkflowBrand.js'

/** @internal */
export interface TracedWorkflow<Command, Decision, Error> {
  readonly decide: ((command: Command) => Result<Decision, Error>) & {
    readonly [WorkflowTypeId]: WorkflowSummary
  }
}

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

type ReflectedRecord = Readonly<Record<PropertyKey, Reflected>>

const MAX_RECORDED_RUNS = 8

const runsBySpan = new WeakMap<Span, Map<string, number>>()

const isRecord = (value: unknown): value is ReflectedRecord =>
  (typeof value === 'object' || typeof value === 'function') && value !== null

const heldUnder = <Holder>(holder: Holder, key: string): Reflected =>
  isRecord(holder) && Object.hasOwn(holder, key) ? holder[key] : undefined

const tagIfPresent = <Value>(value: Value): string | undefined => {
  if (!isRecord(value)) return undefined
  const tag = value['_tag']
  return typeof tag === 'string' ? tag : undefined
}

const outcomeOf = <Value>(value: Value): string =>
  Array.isArray(value) ? `list:${value.length}` : tagIfPresent(value) ?? ''

const memberTagsOf = <Command>(command: Command): Readonly<Record<string, string>> => {
  if (!isRecord(command) || Array.isArray(command)) return {}
  return Object.fromEntries(
    Object.entries(command)
      .filter(([field]) => field !== '_tag')
      .flatMap(([field, member]) => {
        const tag = tagIfPresent(member)
        return tag === undefined ? [] : [[field, tag] as const]
      }),
  )
}

const labelledAttributesOf = <Labels, Value>(labels: Labels, value: Value): Readonly<Record<string, Reflected>> => {
  if (!isRecord(labels) || !isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(labels).flatMap(([field, attribute]) =>
      typeof attribute === 'string' ? [[attribute, value[field]] as const] : []
    ),
  )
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
  { name, labels }: WorkflowSummary,
  command: Command,
  outcome: Result<Decision, Error>,
  ordinal: number,
): Readonly<Record<string, Reflected>> => {
  const commandTag = tagIfPresent(command)
  const outcomeValue = isSuccess(outcome) ? outcome.success : outcome.failure
  const outcomeText = outcomeOf(outcomeValue)
  const outcomeLabels = heldUnder(heldUnder(labels, isSuccess(outcome) ? 'decision' : 'error'), outcomeText)
  // Label keys are never numbered, so a later run writing them would replace the first run's values.
  const writesLabels = ordinal === 1
  return {
    ...writesLabels ? labelledAttributesOf(heldUnder(labels, 'command'), command) : {},
    ...commandTag === undefined ? {} : { [workflowKey(name, ordinal, 'command_tag')]: commandTag },
    [workflowKey(name, ordinal, 'member_tags')]: memberTagsOf(command),
    [workflowKey(name, ordinal, 'outcome')]: outcomeText,
    [workflowKey(name, ordinal, 'result_class')]: isSuccess(outcome) ? 'success' : 'failure',
    ...writesLabels ? labelledAttributesOf(outcomeLabels, outcomeValue) : {},
  }
}

const annotateDecision = <Command, Decision, Error>(
  summary: WorkflowSummary,
  command: Command,
  outcome: Result<Decision, Error>,
): Effect.Effect<void> =>
  Effect.gen(function*() {
    const span = yield* Effect.currentSpan.pipe(Effect.option)
    if (Option.isNone(span)) return
    const ordinal = nextOrdinal(span.value, summary.name)
    if (ordinal > MAX_RECORDED_RUNS) {
      yield* Effect.annotateCurrentSpan({
        [`workflow.${summary.name}.omitted`]: ordinal - MAX_RECORDED_RUNS,
      })
      return
    }
    yield* Effect.annotateCurrentSpan(attributesOf(summary, command, outcome, ordinal))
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
      const summary = workflow.decide[WorkflowTypeId]
      const outcome = workflow.decide(command)
      return Effect.as(annotateDecision(summary, command, outcome), outcome)
    }),
)
