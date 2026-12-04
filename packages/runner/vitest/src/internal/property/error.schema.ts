/// <reference types="vitest/importMeta" />
/**
 * The closed set of property-channel failures (KTD1, R1): refuted, non-boolean, under-covered and self-model, plus
 * the vacuous impostor verdict, the seed store's read failure and a stale explicit replay. Every variant is a `Schema.TaggedError` carrying
 * its own data — the property it names, a rendered-and-projected witness, coverage classes, the law that refused
 * itself — and a zero-argument `message` getter computed only from those fields. Wording is free; nothing reads a
 * message back.
 *
 * @since 4.0.0
 */
import { Match, Option, Schema } from 'effect'
import { PropertyTier } from './budget.schema.js'

/**
 * A property's seed: a whole number a generator chose, never negative (SF-IMP-1).
 *
 * @internal
 */
export const PropertySeed = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(0)),
  Schema.brand('PropertySeed'),
)
/** @internal */
export type PropertySeed = typeof PropertySeed.Type

/**
 * The count of runs a property's check was configured with, never negative (SF-IMP-1).
 *
 * @internal
 */
export const PropertyRunCount = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(0)),
  Schema.brand('PropertyRunCount'),
)
/** @internal */
export type PropertyRunCount = typeof PropertyRunCount.Type

/** @internal */
export const PropertyShrinkCount = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(0)),
  Schema.brand('PropertyShrinkCount'),
)
/** @internal */
export type PropertyShrinkCount = typeof PropertyShrinkCount.Type

/**
 * One witness: the text the renderer prints for a value, and a JSON-safe projection of the same traversal (R3, KD7).
 *
 * @internal
 */
export const Witness = Schema.Struct({
  rendered: Schema.String,
  value: Schema.Json,
})
/** @internal */
export type Witness = typeof Witness.Type

/**
 * One property involved in a failure: its full name, its declaration site, its seed and its run count (R2).
 *
 * @internal
 */
export const PropertyRun = Schema.Struct({
  name: Schema.String,
  site: Schema.NullOr(Schema.String),
  seed: PropertySeed,
  runs: PropertyRunCount,
})
/** @internal */
export type PropertyRun = typeof PropertyRun.Type

/**
 * The kinds a non-boolean verdict can be: every `typeof` result, plus an `Effect` on the sync lane (R4).
 *
 * @internal
 */
export const VerdictKind = Schema.Literals([
  'undefined',
  'object',
  'boolean',
  'number',
  'bigint',
  'string',
  'symbol',
  'function',
  'effect',
])
/** @internal */
export type VerdictKind = typeof VerdictKind.Type

/**
 * A falsified property: the property that ran, the shrunk counterexample the generator settled on, and how many
 * shrink steps it took to reach it (R2-R4).
 *
 * @internal
 */
export class PropertyRefuted
  extends Schema.TaggedError<PropertyRefuted, { readonly brand: unique symbol }>()('PropertyRefuted', {
    property: PropertyRun,
    counterexample: Witness,
    shrinks: PropertyShrinkCount,
    replay: Schema.String,
  })
{
  override get message(): string {
    return `${this.property.name}: the property was falsified within ${String(this.property.runs)} run(s), and ` +
      `${String(this.shrinks)} shrink(s) settled on its input. Shrunk input: ${this.counterexample.rendered}`
  }
}

/** @internal */
export class PropertyExhausted
  extends Schema.TaggedError<PropertyExhausted, { readonly brand: unique symbol }>()('PropertyExhausted', {
    property: PropertyRun,
    discards: PropertyRunCount,
    budget: Schema.Struct({
      runs: PropertyRunCount,
      maxDiscards: Schema.NullOr(PropertyRunCount),
    }),
    replay: Schema.String,
  })
{
  override get message(): string {
    const cap = this.budget.maxDiscards === null
      ? 'no configured discard cap'
      : `a discard cap of ${String(this.budget.maxDiscards)}`
    return `${this.property.name}: the generator discarded ${String(this.discards)} draw(s) under ${cap} ` +
      `within ${String(this.budget.runs)} run(s), so the property was never evaluated. Narrow the generator so ` +
      'it draws admissible values, or raise `maxDiscards`.'
  }
}

/** @internal */
export const RunnerLoad = Schema.Struct({
  cpuMs: Schema.NullOr(Schema.Finite),
  cpuStall: Schema.NullOr(Schema.Finite),
  memoryStall: Schema.NullOr(Schema.Finite),
  memoryFullStall: Schema.NullOr(Schema.Finite),
  stealShare: Schema.NullOr(Schema.Finite),
})
/** @internal */
export type RunnerLoad = typeof RunnerLoad.Type

/** @internal */
export const unknownLoad: RunnerLoad = {
  cpuMs: null,
  cpuStall: null,
  memoryStall: null,
  memoryFullStall: null,
  stealShare: null,
}

/** @internal */
export interface OutOfTimeFacts {
  readonly property: string
  readonly tier: PropertyTier
  readonly runs: number
  readonly seed: number
  readonly draws: number
  readonly elapsedMs: number
  readonly timeoutMs: number
  readonly localRuns: number
  readonly tierRuns: number
  readonly load: RunnerLoad
}

const LOCAL_TIER: PropertyTier = 'local'

const percentOf = (share: number): string => `${(share * 100).toFixed(0)}%`

const shareOf = (part: number, whole: number): number | null => whole > 0 ? part / whole : null

const cpuShareOf = (facts: OutOfTimeFacts): number | null =>
  facts.load.cpuMs === null ? null : shareOf(facts.load.cpuMs, facts.elapsedMs)

const reached = (value: number | null, limit: number): boolean => value !== null && value >= limit

const below = (value: number | null, limit: number): boolean => value !== null && value < limit

interface Gauge {
  readonly label: string
  readonly valueOf: (load: RunnerLoad) => number | null
  readonly contendedAt: number
  readonly reason: (share: number) => string
}

const GAUGES: ReadonlyArray<Gauge> = [
  {
    label: 'CPU stall',
    valueOf: (load) => load.cpuStall,
    contendedAt: 0.2,
    reason: (share) => `tasks waited for a CPU ${percentOf(share)} of the time`,
  },
  {
    label: 'memory stall',
    valueOf: (load) => load.memoryStall,
    contendedAt: 0.05,
    reason: (share) => `tasks waited on memory reclaim ${percentOf(share)} of the time`,
  },
  {
    label: 'full memory stall',
    valueOf: (load) => load.memoryFullStall,
    contendedAt: 0.01,
    reason: (share) => `every task stalled on memory ${percentOf(share)} of the time`,
  },
  {
    label: 'steal',
    valueOf: (load) => load.stealShare,
    contendedAt: 0.1,
    reason: (share) => `the hypervisor stole ${percentOf(share)} of CPU time`,
  },
]

const reasonsAt = (gauge: Gauge, value: number): ReadonlyArray<string> =>
  value >= gauge.contendedAt ? [gauge.reason(value)] : []

const reasonsOf = (gauge: Gauge, value: number | null): ReadonlyArray<string> =>
  value === null ? [] : reasonsAt(gauge, value)

const LOW_CPU_SHARE = 0.5

const mildlyContended = (load: RunnerLoad): boolean => reached(load.cpuStall, 0.1) || reached(load.stealShare, 0.05)

const starvedThreadReasons = (load: RunnerLoad, share: number): ReadonlyArray<string> =>
  mildlyContended(load) ? [`its thread was on a CPU for ${percentOf(share)} of the wall time`] : []

const lowShareReasonsAt = (load: RunnerLoad, share: number): ReadonlyArray<string> =>
  share < LOW_CPU_SHARE ? starvedThreadReasons(load, share) : []

const lowShareReasons = (facts: OutOfTimeFacts): ReadonlyArray<string> => {
  const share = cpuShareOf(facts)
  return share === null ? [] : lowShareReasonsAt(facts.load, share)
}

const contentionOf = (facts: OutOfTimeFacts): ReadonlyArray<string> => [
  ...GAUGES.flatMap((gauge) => reasonsOf(gauge, gauge.valueOf(facts.load))),
  ...lowShareReasons(facts),
]

const readingOf = (gauge: Gauge, value: number | null): string =>
  `${gauge.label} ${value === null ? 'unavailable' : percentOf(value)}`

const cpuTimeOf = (facts: OutOfTimeFacts): string =>
  facts.load.cpuMs === null
    ? 'thread CPU time unavailable'
    : `thread CPU time ${String(Math.round(facts.load.cpuMs))} ms of ${String(Math.round(facts.elapsedMs))} ms wall`

const cpuShareReadingOf = (share: number | null): string =>
  `CPU share ${share === null ? 'unavailable' : percentOf(share)}`

const loadLineOf = (facts: OutOfTimeFacts): string =>
  `Runner load over the draws: ${
    [
      cpuTimeOf(facts),
      cpuShareReadingOf(cpuShareOf(facts)),
      ...GAUGES.map((gauge) => readingOf(gauge, gauge.valueOf(facts.load))),
    ].join(', ')
  }.`

const perDrawOf = (facts: OutOfTimeFacts): string =>
  facts.draws === 0
    ? 'no draw finished'
    : `${(facts.elapsedMs / facts.draws).toFixed(1)} ms per draw`

const tierBudgetGapOf = (facts: OutOfTimeFacts): string =>
  facts.runs > facts.localRuns
    ? `A run with AGENT set uses the \`${LOCAL_TIER}\` tier's ${String(facts.localRuns)} draws instead, ` +
      'which is why the same property can pass there.'
    : `That is no more than the \`${LOCAL_TIER}\` tier's ${String(facts.localRuns)} draws, so a dev run is no cheaper.`

const tierGapOf = (facts: OutOfTimeFacts): string =>
  facts.runs === facts.tierRuns
    ? tierBudgetGapOf(facts)
    : `The count is set explicitly, not by the tier's ${String(facts.tierRuns)}, so AGENT does not change it.`

const drawCostOf = (cpuMs: number, draws: number): string =>
  draws === 0 ? '' : ` Each draw cost ${(cpuMs / draws).toFixed(1)} ms of CPU.`

const cpuPerDrawOf = (facts: OutOfTimeFacts): string =>
  facts.load.cpuMs === null ? '' : drawCostOf(facts.load.cpuMs, facts.draws)

const contendedVerdictOf = (facts: OutOfTimeFacts, reasons: ReadonlyArray<string>): ReadonlyArray<string> => [
  `The runner starved this property: ${reasons.join('; ')}.${cpuPerDrawOf(facts)} The test is not the fault; do ` +
  'not rewrite it or raise its timeout. Give the runner the CPU and memory its jobs need, or run fewer test ' +
  'processes beside it.',
  `Reproduce it on an idle machine with ${tierRerunOf(facts.tier, facts.seed)}.`,
]

const waitingVerdictOf = (facts: OutOfTimeFacts): ReadonlyArray<string> => [
  `The runner was not contended, yet the property's thread was on a CPU for only ` +
  `${percentOf(cpuShareOf(facts) ?? 0)} of the wall time, so the draws spent it waiting: on IO, timers, locks, ` +
  'subprocesses or other threads.',
  `Reproduce it with ${tierRerunOf(facts.tier, facts.seed)}.`,
  'Take the waiting out of the draw: replace real IO, sleeps and subprocesses with in-memory ports and a test clock.',
]

const ownCostVerdictOf = (facts: OutOfTimeFacts): ReadonlyArray<string> => [
  `Nothing measured shows the runner starved this property, so the draws are the cost.${cpuPerDrawOf(facts)} ` +
  `The \`${facts.tier}\` tier draws ${String(facts.runs)} times. ${tierGapOf(facts)}`,
  `Reproduce it at this depth with ${tierRerunOf(facts.tier, facts.seed)}.`,
  'Make each draw cheaper: draw smaller inputs, generate values inside the domain instead of filtering them, and ' +
  'move fixed setup out of the draw; or delete a test that checks one fixed scenario. Raising the timeout, ' +
  'lowering the run count or narrowing the generator only hides the cost.',
]

const undeterminedVerdictOf = (facts: OutOfTimeFacts): ReadonlyArray<string> => [
  `The property's thread was on a CPU for only ${percentOf(cpuShareOf(facts) ?? 0)} of the wall time, and this ` +
  'platform gives no CPU stall or steal reading, so the cause is undetermined: either the runner starved the ' +
  'property or its draws waited on IO, timers, locks or other threads.',
  `Rerun it on an idle machine with ${tierRerunOf(facts.tier, facts.seed)}. If it passes there, the runner is the ` +
  'cause and the test needs no change.',
]

const contentionMeasured = (load: RunnerLoad): boolean => load.cpuStall !== null || load.stealShare !== null

const lowShareVerdictOf = (facts: OutOfTimeFacts): ReadonlyArray<string> =>
  contentionMeasured(facts.load) ? waitingVerdictOf(facts) : undeterminedVerdictOf(facts)

const uncontendedVerdictOf = (facts: OutOfTimeFacts): ReadonlyArray<string> =>
  below(cpuShareOf(facts), LOW_CPU_SHARE) ? lowShareVerdictOf(facts) : ownCostVerdictOf(facts)

const verdictOf = (facts: OutOfTimeFacts, reasons: ReadonlyArray<string>): ReadonlyArray<string> =>
  reasons.length > 0 ? contendedVerdictOf(facts, reasons) : uncontendedVerdictOf(facts)

/** @internal */
export const outOfTimeText = (facts: OutOfTimeFacts): string =>
  [
    `${facts.property}: ran out of time after ${String(facts.draws)} of ${String(facts.runs)} draws in ` +
    `${String(Math.round(facts.elapsedMs))} ms (${perDrawOf(facts)}) under the \`${facts.tier}\` tier, against ` +
    `the test's ${String(Math.round(facts.timeoutMs))} ms timeout.`,
    loadLineOf(facts),
    ...verdictOf(facts, contentionOf(facts)),
  ].join('\n')

const tierRerunOf = (tier: PropertyTier, seed: number): string => `PROPERTY_TIER=${tier} PROPERTY_SEED=${String(seed)}`

/** @internal */
export class PropertyOutOfTime
  extends Schema.TaggedError<PropertyOutOfTime, { readonly brand: unique symbol }>()('PropertyOutOfTime', {
    property: PropertyRun,
    tier: PropertyTier,
    draws: PropertyRunCount,
    elapsedMs: Schema.Finite,
    timeoutMs: Schema.Finite,
    localRuns: PropertyRunCount,
    tierRuns: PropertyRunCount,
    load: RunnerLoad,
    replay: Schema.String,
  })
{
  /** The variables that rerun this property at its tier's depth and seed; the failure record's rerun line leads with them. */
  get rerunEnv(): string {
    return tierRerunOf(this.tier, this.property.seed)
  }

  override get message(): string {
    return outOfTimeText({
      property: this.property.name,
      tier: this.tier,
      runs: this.property.runs,
      seed: this.property.seed,
      draws: this.draws,
      elapsedMs: this.elapsedMs,
      timeoutMs: this.timeoutMs,
      localRuns: this.localRuns,
      tierRuns: this.tierRuns,
      load: this.load,
    })
  }
}

/**
 * A verdict that was not a literal boolean: the property that ran, the first drawn values whose verdict was not a
 * boolean, and every kind of value the property returned (R4).
 *
 * @internal
 */
export class NonBooleanVerdict
  extends Schema.TaggedError<NonBooleanVerdict, { readonly brand: unique symbol }>()('NonBooleanVerdict', {
    property: PropertyRun,
    drawn: Witness,
    returned: Schema.Array(VerdictKind),
    replay: Schema.String,
  })
{
  override get message(): string {
    return `${this.property.name}: the property returned no boolean; it returned ${this.returned.join(', ')}. ` +
      'A property must return a literal boolean verdict — asserting with expect(), or returning an Option, ' +
      'Result or object, is not a verdict.'
  }
}

/**
 * One coverage class left under its minimum: its label, hits, runs and required share (R7).
 *
 * @internal
 */
export const CoverageClassFailure = Schema.Struct({
  label: Schema.String,
  hits: Schema.Int,
  runs: Schema.Int,
  minimum: Schema.Finite,
})
/** @internal */
export type CoverageClassFailure = typeof CoverageClassFailure.Type

/**
 * A property whose declared coverage classes stayed under their minima: the property and the failed classes, in
 * declaration order (R7).
 *
 * @internal
 */
export class CoverageBelowMinimum
  extends Schema.TaggedError<CoverageBelowMinimum, { readonly brand: unique symbol }>()('CoverageBelowMinimum', {
    property: PropertyRun,
    classes: Schema.Array(CoverageClassFailure),
    replay: Schema.String,
  })
{
  override get message(): string {
    const lines = this.classes.map((entry) =>
      `coverage ${entry.label}: ${entry.hits}/${entry.runs} of runs, below the required ${entry.minimum}`
    )
    return `${this.property.name}: ${lines.join('\n')}`
  }
}

/**
 * A model law given the subject itself as its oracle, so it compares nothing (R13).
 *
 * @internal
 */
export class SelfModelLaw
  extends Schema.TaggedError<SelfModelLaw, { readonly brand: unique symbol }>()('SelfModelLaw', {
    law: Schema.String,
    site: Schema.NullOr(Schema.String),
  })
{
  override get message(): string {
    return `${this.law}: the model is the subject itself; a model law must compare against an independent oracle.`
  }
}

/**
 * A seed-store line that could not be decoded (R16, KTD6).
 *
 * @internal
 */
export class SeedStoreUnreadable
  extends Schema.TaggedError<SeedStoreUnreadable, { readonly brand: unique symbol }>()('SeedStoreUnreadable', {
    file: Schema.String,
    line: Schema.Int,
    detail: Schema.String,
  })
{
  override get message(): string {
    return `the seed store ${this.file} line ${this.line} could not be read: ${this.detail}`
  }
}

/**
 * What a subject's constant impostor froze for one property: each frozen key — the subject itself, or a record
 * member — with the value its first call returned (R4, R6). Empty when the property never called the subject.
 *
 * @internal
 */
export const FrozenOutput = Schema.Struct({
  member: Schema.String,
  output: Witness,
})
/** @internal */
export type FrozenOutput = typeof FrozenOutput.Type

/**
 * The impostor's frozen outputs (R4).
 *
 * @internal
 */
export const Frozen = Schema.TaggedStruct('Frozen', {
  outputs: Schema.Array(FrozenOutput),
})
/** @internal */
export type Frozen = typeof Frozen.Type

/**
 * A property whose body never called the subject during the vacuity check: nothing was frozen (R6).
 *
 * @internal
 */
export const NeverCalled = Schema.TaggedStruct('NeverCalled', {})
/** @internal */
export type NeverCalled = typeof NeverCalled.Type

/**
 * One non-refuting property of a vacuous subject: the property it ran, and whether the impostor was called (R5).
 *
 * @internal
 */
export const VacuousPropertyRun = Schema.Struct({
  property: PropertyRun,
  frozen: Schema.Union([Frozen, NeverCalled]),
})
/** @internal */
export type VacuousPropertyRun = typeof VacuousPropertyRun.Type

/**
 * One vacuous subject: what it is, and every non-refuting property in the file that ran over it (R5).
 *
 * @internal
 */
export const VacuousSubject = Schema.Struct({
  label: Schema.String,
  properties: Schema.Array(VacuousPropertyRun),
})
/** @internal */
export type VacuousSubject = typeof VacuousSubject.Type

/**
 * A law kind exempt from the impostor gate in a refused file: its name and the kind that exempted it (R6).
 *
 * @internal
 */
export const ExemptLaw = Schema.Struct({
  name: Schema.String,
  kind: Schema.String,
})
/** @internal */
export type ExemptLaw = typeof ExemptLaw.Type

const REPAIR_ADVICE = 'Laws that only relate outputs to each other (additivity, idempotence, commutativity, ' +
  'round trips through the subject) hold for such constants. Pin the output to the input: compare against an ' +
  'independent model (`subject(x)` equals a straightforward reimplementation), or conjoin a base case ' +
  '(`subject([one])` equals its known value). Also check that the body calls the `subject` it was given, not ' +
  'the imported implementation.'

const fakeTextOf = (run: VacuousPropertyRun): ReadonlyArray<string> =>
  Match.value(run.frozen).pipe(
    Match.tag('Frozen', (frozen) =>
      frozen.outputs.map((entry) => `${entry.member} always returned ${entry.output.rendered}`)),
    Match.tag('NeverCalled', (): ReadonlyArray<string> => []),
    Match.exhaustive,
  )

const subjectMessageOf = (subject: VacuousSubject): string => {
  const names = subject.properties.map((run) => run.property.name).join(', ')
  const runs = subject.properties.reduce((total, run) => total + run.property.runs, 0)
  const fakes = subject.properties.flatMap(fakeTextOf)
  const fake = fakes.length === 0 ? 'was never called' : fakes.join('; ')
  return `${names}: no property in this file refuted the constant impostor of this subject ` +
    `(${subject.label}), so nothing here pins it down. It held for ${String(runs)} run(s) against a fake that ` +
    `${fake}, whatever the input. ${REPAIR_ADVICE}`
}

/**
 * Thrown at file end when no property in the file refuted a subject's constant impostor (R12, R5, R6).
 *
 * @internal
 */
export class VacuousProperty
  extends Schema.TaggedError<VacuousProperty, { readonly brand: unique symbol }>()('VacuousProperty', {
    subjects: Schema.Array(VacuousSubject),
    exempt: Schema.Array(ExemptLaw),
    replay: Schema.String,
  })
{
  override get message(): string {
    return this.subjects.map(subjectMessageOf).join('\n\n')
  }
}

/** @internal */
export class ReplayUnreadable
  extends Schema.TaggedError<ReplayUnreadable, { readonly brand: unique symbol }>()('ReplayUnreadable', {
    text: Schema.String,
  })
{
  override get message(): string {
    return `CONFORMANCE_REPLAY names neither a seed and path nor a property entry: ${this.text}`
  }
}

/**
 * An explicit `CONFORMANCE_REPLAY` replay whose recorded failure no longer reproduces: after the root re-check,
 * the replay still mismatched, so no draw reproduces the failure the text names. The recorded seed-store path is
 * not this — there the entry is one candidate among the novel draws, and only a draw that still fails refutes.
 *
 * @internal
 */
export class ReplayNoLongerReproduces
  extends Schema.TaggedError<ReplayNoLongerReproduces, { readonly brand: unique symbol }>()(
    'ReplayNoLongerReproduces',
    {
      property: PropertyRun,
      replay: Schema.String,
    },
  )
{
  override get message(): string {
    return `${this.property.name}: the CONFORMANCE_REPLAY replay ${this.replay} no longer reproduces a failure ` +
      'for this property; the case it named is gone or its generator changed.'
  }
}

/**
 * Thrown when a law kind is given a record `of`, which cannot be spread into its subject.
 *
 * @internal
 */
export class NonTupleOf extends Schema.TaggedError<NonTupleOf, { readonly brand: unique symbol }>()('NonTupleOf', {
  detail: Schema.String,
}) {
  override get message(): string {
    return this.detail
  }
}

const REFUSED_WHOLE_NUMBERS: ReadonlyArray<number> = [-1, 1.5]

/** The domain rule both refinements restate: a property's seed and run count are whole and never negative. */
const nonNegativeInteger = (value: number): boolean => Number.isInteger(value) && value >= 0

if (import.meta.vitest !== void 0) {
  // Dynamic: tsdown defines `import.meta.vitest` as `undefined`, so a static import would enter the published graph.
  const { it } = await import('@systemfsoftware/vitest')

  const acceptsSeed = (value: number): boolean => Option.isSome(Schema.decodeOption(PropertySeed)(value))
  const acceptsRunCount = (value: number): boolean => Option.isSome(Schema.decodeOption(PropertyRunCount)(value))

  const agreesAtBoundaries = (accepts: (value: number) => boolean, value: number): boolean =>
    [...REFUSED_WHOLE_NUMBERS, value].every((candidate) => accepts(candidate) === nonNegativeInteger(candidate))

  it.prop(
    '∀n_PropertySeedRefusal_≡NonNegativeInteger',
    { of: [Schema.Int], subject: { accepts: acceptsSeed } },
    (seed, [value]) => agreesAtBoundaries(seed.accepts, value),
  )

  it.prop(
    '∀n_PropertyRunCountRefusal_≡NonNegativeInteger',
    { of: [Schema.Int], subject: { accepts: acceptsRunCount } },
    (runCount, [value]) => agreesAtBoundaries(runCount.accepts, value),
  )
}
