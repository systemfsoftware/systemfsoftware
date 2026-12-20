/**
 * @internal The lawful property engine (R11-R15): a property names the function under test, takes a budget
 * that merges its own fields over the configured default over `runs: 100`, accepts only a literal boolean
 * verdict (or an `Effect` of one), judges coverage classes with QuickCheck's sequential test, and defers the
 * constant-impostor verdict to the end of the file.
 *
 * `of` accepts what upstream accepts — a tuple or record of Schemas or Arbitraries (KTD10) — and `holds`
 * receives the generated values exactly as drawn, typed by the gens that produced them.
 */
import * as Arbitrary from 'effect/Arbitrary'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import type * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import type * as Path from 'effect/Path'
import * as Predicate from 'effect/Predicate'
import * as Random from 'effect/Random'
import * as Ref from 'effect/Ref'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { PropertyConfig, type PropertySettings } from '../../config.js'
import { type PropertyReplay, ReplayChannelFromText } from '../../replay.schema.js'
import { callFrame, withRaisingFrame } from '../call-site.js'
import { InvalidBudget } from '../errors.schema.js'
import { type TestIdentity, witnessOf } from '../failure-record.js'
import { providedCommit } from '../provided.js'
import { tierBudgetOf, withSeedOverride } from './budget.js'
import { countHit, type CoverageClass, type CoverageDraw, type CoverageFailure, judgeCoverage } from './coverage.js'
import { type DrawMeter, lateRunOf, type MeteredRun, outOfTimeFactsOf, PropertyDrawMeter } from './deadline.js'
import { checkDefaultsKey, type ProvidedCheckDefaults } from './defaults.js'
import {
  CoverageBelowMinimum,
  NonBooleanVerdict,
  PropertyExhausted,
  PropertyOutOfTime,
  PropertyRefuted,
  type PropertyRun,
  PropertyRunCount,
  PropertySeed,
  PropertyShrinkCount,
  ReplayNoLongerReproduces,
  ReplayUnreadable,
  SelfModelLaw,
  type VerdictKind,
} from './error.schema.js'
import { type FileLedger, type Impostor, impostorOf, type Opaque, type Refutation, type Subject } from './impostor.js'
import {
  deterministicHolds,
  idempotentHolds,
  invariantHolds,
  type LawApi,
  type LawKind,
  type LawSubject,
  metamorphicHolds,
  modelHolds,
  roundTripHolds,
  spreadValues,
} from './kinds.js'
import { plainReplayTextOf, refutedReplayTextOf, rootTokensOf, selectReplayEntry, tokenOfReplay } from './replay.js'
import {
  decodeStoreLines,
  entriesForProperty,
  nonBooleanEntryOf,
  refutedEntryOf,
  replayEntryOf as storedReplayEntryOf,
  shouldAppendEntry,
} from './seed-record.js'
import { appendStoreEntry, readStoreLines, storeFileOf } from './seed-store.js'
import type { SeedStoreEntry } from './seed-store.schema.js'
import { identityHash, resolveSeed, topUpSeed } from './seed.js'

/** @internal */
export type ArbitraryInput = Schema.Top | Arbitrary.Arbitrary<Schema.Top['Type']>

/** @internal */
export type Gens = ReadonlyArray<ArbitraryInput> | { readonly [key: string]: ArbitraryInput }

type Generated<I> = I extends Schema.Schema<infer T> ? T : I extends Arbitrary.Arbitrary<infer A> ? A : never

/** @internal */
export type Values<G extends Gens> = { readonly [K in keyof G]: Generated<G[K]> }

/** @internal */
export type ElementValues<G extends Gens> = G extends ReadonlyArray<ArbitraryInput> ? Generated<G[number]> : never

/** @internal */
export type PropertySubject = Subject

/** @internal */
export type CoveragePredicate<G extends Gens> = (...values: ReadonlyArray<ElementValues<G>>) => boolean

type PropertyRuns<N extends number> = number extends N ? number
  : `${N}` extends `-${bigint}` ? never
  : `${N}` extends `${bigint}` ? (N extends 0 ? never : N)
  : never

/** @internal */
export interface PropertySpec<G extends Gens, S extends PropertySubject, N extends number> {
  readonly of: G
  readonly subject: S
  /**
   * The property's own run count. Omitted, the configured default applies; when the run provides none,
   * the built-in default of 100 does.
   */
  readonly runs?: N & PropertyRuns<N>
  /** Labelled input predicates, each with the minimum share of runs it must see (R14). */
  readonly cover?: Readonly<Record<string, readonly [CoveragePredicate<G>, number]>>
  /** The property's own check options, merged field by field over the provided and built-in defaults. */
  readonly arbitrary?: Arbitrary.CheckOptions
}

/** @internal */
export interface PropertyTask {
  /** The property's run-time identity (KTD3): its package, project-relative file and full name. */
  readonly identity: TestIdentity
  /** The absolute path of the test file whose seed store is read and written beside it (KTD6); `null` keeps no store. */
  readonly filepath: string | null
  /** The budget the run provided itself, or `undefined` for its tier's budget. */
  readonly budget: ProvidedCheckDefaults | undefined
  /** The draws counted against the test's own timeout, or `undefined` when nothing times the run. */
  readonly meter: DrawMeter | undefined
}

/** @internal */
export interface PropertyRuntime<R> {
  /** Registers the property's program; the runtime runs it inside the test it registers, under that test's binding. */
  readonly register: (
    name: string,
    program: (task: PropertyTask) => Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, never>,
  ) => void
  readonly provide: <A, E>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, never>
  readonly ledgerFor: (file: string) => FileLedger
  /** The test file whose properties are being registered. */
  readonly filepath: () => string
}

/** @internal */
export interface PropApi<R> {
  readonly prop: <const G extends Gens, S extends PropertySubject, N extends number>(
    name: string,
    spec: PropertySpec<G, S, N>,
    holds: (subject: S, values: Values<G>) => boolean,
  ) => void
  readonly effectProp: <const G extends Gens, S extends PropertySubject, N extends number, E>(
    name: string,
    spec: PropertySpec<G, S, N>,
    holds: (subject: S, values: Values<G>) => Effect.Effect<boolean, E, R>,
  ) => void
  readonly law: LawApi
}

const REWRITE = 'it.prop(name, { of, subject, runs }, holds)'

type Lane = 'sync' | 'effect'

type Verdict<E, R> = boolean | Effect.Effect<boolean, E, R>

type CoverageEntry<G extends Gens> = readonly [CoveragePredicate<G>, number]

type CoverSpec<G extends Gens> = Readonly<Record<string, CoverageEntry<G>>>

type CoverEntries<G extends Gens> = ReadonlyArray<readonly [string, CoverageEntry<G>]>

interface Budget {
  readonly runs: number
  readonly options: Arbitrary.CheckOptions
  readonly seed: number
}

interface Registration<G extends Gens, S extends PropertySubject, E, R> {
  readonly runtime: PropertyRuntime<R>
  readonly name: string
  readonly spec: PropertySpec<G, S, number>
  readonly holds: (subject: S, values: Values<G>) => Verdict<E, R>
  readonly lane: Lane
  readonly gate: boolean
  /** The site the property was declared at, captured there because the fork judges it later (KTD6). */
  readonly site: string | undefined
  /** The test file that declared the property, so its verdict belongs to that file's ledger (R20). */
  readonly file: string
  /** The law kind this property is exempt from the impostor gate by, recorded when the property runs. */
  readonly exempt: { readonly name: string; readonly kind: string } | undefined
}

interface Run<G extends Gens, S extends PropertySubject, E, R> {
  readonly name: string
  readonly lane: Lane
  readonly subject: S
  readonly holds: (subject: S, values: Values<G>) => Verdict<E, R>
  readonly arbitrary: Arbitrary.Arbitrary<Values<G>>
  readonly observe: (values: Values<G>) => void
  readonly options: Arbitrary.CheckOptions
  readonly seed: number
  /** The property's unsalted identity hash, which its replay entries are keyed by (KTD4, R9). */
  readonly identityHash: number
  /** The property's declaration site, which its failure leads with (KTD6). */
  readonly site: string | undefined
  /** The file ledger the impostor verdict is recorded into (KTD10). */
  readonly ledger: FileLedger
}

/** The non-boolean verdicts a run saw: every kind returned, and the first drawn values whose verdict was not a boolean. */
interface Violations {
  readonly kinds: Array<VerdictKind>
  drawn: Opaque
  seen: boolean
}

const newViolations = (): Violations => ({ kinds: [], drawn: undefined, seen: false })

interface Checked<G extends Gens> {
  readonly violations: Violations
  readonly result: Arbitrary.CheckResult<Values<G>, Opaque>
}

interface CoverageRecorder<G extends Gens> {
  readonly observe: (values: Values<G>) => void
  readonly judge: () => ReadonlyArray<CoverageFailure>
}

const DEFAULT_RUNS = 100

const isPositiveInteger = (runs: number): boolean => Number.isInteger(runs) && runs > 0

const describeRuns = (runs: number): string => Number.isInteger(runs) ? `${String(runs)}` : 'a non-integer'

const invalidPropertyBudget = (name: string, runs: number): string =>
  `${name}: pass a positive integer \`runs\`; received ${describeRuns(runs)}. Write ${REWRITE}.`

const invalidProvidedBudget = (runs: number): string =>
  `the configured property budget (${checkDefaultsKey}) supplies \`runs\`: ${describeRuns(runs)}; ` +
  'it must be a positive integer.'

const invalidPropertySeed = (name: string, seed: number): string =>
  `${name}: pass a non-negative integer \`seed\`; received ${describeRuns(seed)}. Write ${REWRITE}.`

const isNonInteger = (value: number): boolean => Number.isInteger(value) === false

const isNegative = (value: number): boolean => value < 0

const isInvalidSeedNumber = (value: number): boolean => isNonInteger(value) || isNegative(value)

const isInvalidSeed = (seed: string | number | undefined): seed is number =>
  typeof seed === 'number' && isInvalidSeedNumber(seed)

const requireOwnSeed = (name: string, seed: string | number | undefined): void => {
  if (isInvalidSeed(seed)) throw InvalidBudget.make({ detail: invalidPropertySeed(name, seed) })
}

const requirePositiveRuns = (message: (runs: number) => string, runs: number | undefined): void => {
  if (isInvalidRuns(runs)) throw InvalidBudget.make({ detail: message(runs) })
}

const isInvalidRuns = (runs: number | undefined): runs is number =>
  runs !== undefined && isPositiveInteger(runs) === false

type BudgetInput = { readonly runs?: number | undefined; readonly arbitrary?: Arbitrary.CheckOptions | undefined }

/** The property's own explicit fields, a property-level `runs` outranking the same field in `arbitrary`. */
const explicitOptions = (spec: BudgetInput): Arbitrary.CheckOptions =>
  spec.runs === undefined ? { ...spec.arbitrary } : { ...spec.arbitrary, runs: spec.runs }

const mergedOptions = (
  provided: ProvidedCheckDefaults | undefined,
  explicit: Arbitrary.CheckOptions,
): Arbitrary.CheckOptions => ({ runs: DEFAULT_RUNS, ...provided, ...explicit })

const resolvedRuns = (options: Arbitrary.CheckOptions): number => options.runs ?? DEFAULT_RUNS

/**
 * The effective check options: the property's own fields over the configured default over `runs: 100`,
 * merged field by field so a property that sets only `runs` still inherits the configured size and caps.
 * `PROPERTY_RUNS` and `PROPERTY_SEED` apply last, over both. Otherwise the resolved seed replaces the provided and
 * explicit `seed` fields, which are inputs to the derivation rather than a shared stream (KTD4).
 */
const EMPTY_PROVIDED_BUDGET: ProvidedCheckDefaults = {}

const overriddenRuns = (options: Arbitrary.CheckOptions, runs: Option.Option<number>): Arbitrary.CheckOptions =>
  Option.match(runs, { onNone: () => options, onSome: (count) => ({ ...options, runs: count }) })

const resolveBudget = (
  name: string,
  spec: BudgetInput,
  task: PropertyTask,
  fresh: number,
  settings: PropertySettings,
): Budget => {
  const explicit = explicitOptions(spec)
  const provided = task.budget ?? EMPTY_PROVIDED_BUDGET
  requirePositiveRuns((runs) => invalidPropertyBudget(name, runs), explicit.runs)
  requirePositiveRuns(invalidProvidedBudget, provided.runs)
  requireOwnSeed(name, explicit.seed)
  const options = overriddenRuns(mergedOptions(task.budget, explicit), settings.runs)
  const seed = Option.getOrElse(
    settings.seed,
    () => resolveSeed({ own: explicit.seed, provided: provided.seed, identity: task.identity, fresh }),
  )
  return { runs: resolvedRuns(options), options: { ...options, seed }, seed }
}

const toArbitrary = (input: ArbitraryInput): Arbitrary.Arbitrary<Opaque> =>
  Schema.isSchema(input) ? Arbitrary.schema(input) : input

const assignArbitrary = (
  built: Record<string, Arbitrary.Arbitrary<Opaque>>,
  of: { readonly [key: string]: ArbitraryInput },
  key: string,
): void => {
  const input = of[key]
  if (input !== undefined) built[key] = toArbitrary(input)
}

const recordArbitraries = (
  of: { readonly [key: string]: ArbitraryInput },
): Record<string, Arbitrary.Arbitrary<Opaque>> => {
  const built: Record<string, Arbitrary.Arbitrary<Opaque>> = {}
  for (const key of Object.keys(of)) assignArbitrary(built, of, key)
  return built
}

const isTupleOf = (of: Gens): of is ReadonlyArray<ArbitraryInput> => Array.isArray(of)

/**
 * The Arbitrary of the generated values. The overload carries `Values<G>` for callers; the implementation
 * only produces the runtime shape, which is the tuple or the record the gens described.
 */
function arbitraryOf<G extends Gens>(of: G): Arbitrary.Arbitrary<Values<G>>
function arbitraryOf(of: Gens): Arbitrary.Arbitrary<Opaque> {
  return isTupleOf(of) ? Arbitrary.all(of.map(toArbitrary)) : Arbitrary.all(recordArbitraries(of))
}

const minimumOf = <G extends Gens>(entry: CoverageEntry<G>): number => entry[1]

const seedClasses = <G extends Gens>(entries: CoverEntries<G>): Map<string, CoverageClass> => {
  const classes = new Map<string, CoverageClass>()
  for (const [label, entry] of entries) classes.set(label, { hits: 0, minimum: minimumOf(entry) })
  return classes
}

const satisfiedLabels = <G extends Gens>(entries: CoverEntries<G>, values: Values<G>): ReadonlyArray<string> =>
  entries.filter(([, entry]) => entry[0](...spreadValues(values))).map(([label]) => label)

const observeRun = <G extends Gens>(
  classes: Map<string, CoverageClass>,
  counter: { runs: number },
  entries: CoverEntries<G>,
  values: Values<G>,
): void => {
  counter.runs = counter.runs + 1
  for (const label of satisfiedLabels(entries, values)) countHit(classes, label)
}

const drawFor = <G extends Gens>(
  entries: CoverEntries<G>,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  seed: number,
): CoverageDraw => {
  const drawn = Ref.makeUnsafe(0)
  return {
    more: (count) => {
      const soFar = Effect.runSync(Ref.getAndUpdate(drawn, (total) => total + count))
      const sampled = Effect.runSync(
        Arbitrary.sampleEffect(arbitrary, { count, seed: topUpSeed(seed, soFar) }).pipe(Effect.orDie),
      )
      return sampled.map((values) => satisfiedLabels(entries, values))
    },
  }
}

const noCoverage = <G extends Gens>(): CoverageRecorder<G> => ({
  observe: () => undefined,
  judge: () => [],
})

const liveCoverage = <G extends Gens>(
  cover: CoverSpec<G>,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  seed: number,
): CoverageRecorder<G> => {
  const entries: CoverEntries<G> = Object.entries(cover)
  const classes = seedClasses(entries)
  const counter: { runs: number } = { runs: 0 }
  return {
    observe: (values) => observeRun(classes, counter, entries, values),
    judge: () =>
      judgeCoverage({
        classes: Object.fromEntries(classes),
        runs: counter.runs,
        draw: drawFor(entries, arbitrary, seed),
      }),
  }
}

const makeCoverage = <G extends Gens>(
  cover: CoverSpec<G> | undefined,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  seed: number,
): CoverageRecorder<G> => cover === undefined ? noCoverage() : liveCoverage(cover, arbitrary, seed)

const verdictKindOf = (verdict: Opaque): VerdictKind =>
  Match.value(verdict).pipe(
    Match.when(Effect.isEffect, (): VerdictKind => 'effect'),
    Match.orElse((value): VerdictKind => typeof value),
  )

const noteKind = (violations: Violations, kind: VerdictKind): void => {
  if (violations.kinds.includes(kind) === false) violations.kinds.push(kind)
}

const noteDrawn = (violations: Violations, values: Opaque): void => {
  if (violations.seen === false) {
    violations.seen = true
    violations.drawn = values
  }
}

const noteVerdict = (violations: Violations, verdict: Opaque, values: Opaque): boolean => {
  noteKind(violations, verdictKindOf(verdict))
  noteDrawn(violations, values)
  return true
}

const literalVerdict = (verdict: Opaque, violations: Violations, values: Opaque): boolean =>
  typeof verdict === 'boolean' ? verdict : noteVerdict(violations, verdict, values)

const effectVerdict = <E, R>(
  lane: Lane,
  verdict: Effect.Effect<boolean, E, R>,
  violations: Violations,
  values: Opaque,
): Effect.Effect<boolean, E, R> =>
  lane === 'sync'
    ? Effect.succeed(noteVerdict(violations, verdict, values))
    : Effect.map(verdict, (value) => literalVerdict(value, violations, values))

const verdictFor = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  values: Values<G>,
  violations: Violations,
): Effect.Effect<boolean, E, R> => {
  run.observe(values)
  const verdict = run.holds(run.subject, values)
  return Effect.isEffect(verdict)
    ? effectVerdict(run.lane, verdict, violations, values)
    : Effect.succeed(literalVerdict(verdict, violations, values))
}

const tolerateInterruption = <E>(
  cause: Cause.Cause<E>,
): Effect.Effect<boolean, Cause.Cause<E>> => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.fail(cause)

const evaluated = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  violations: Violations,
  values: Values<G>,
): Effect.Effect<boolean, Cause.Cause<E>, R> =>
  Effect.catchCause(Effect.suspend(() => verdictFor(run, values, violations)), tolerateInterruption)

const meteredPropertyOf = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  metered: MeteredRun,
): PropertyRun => ({
  name: run.name,
  site: run.site ?? null,
  seed: seeded(metered.seed),
  runs: runCounted(metered.runs),
})

const outOfTimeOf = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  meter: DrawMeter,
  metered: MeteredRun,
): PropertyOutOfTime => {
  const facts = outOfTimeFactsOf(meter, metered)
  return PropertyOutOfTime.make({
    property: meteredPropertyOf(run, metered),
    tier: facts.tier,
    draws: runCounted(facts.draws),
    elapsedMs: facts.elapsedMs,
    timeoutMs: facts.timeoutMs,
    localRuns: runCounted(facts.localRuns),
    tierRuns: runCounted(facts.tierRuns),
    load: facts.load,
    replay: plainReplayTextOf({ property: run.identityHash, seed: metered.seed, runs: metered.runs }),
  })
}

const countedEvaluation = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  violations: Violations,
  values: Values<G>,
  meter: DrawMeter,
): Effect.Effect<boolean, Cause.Cause<E>, R> => {
  meter.draws = meter.draws + 1
  return evaluated(run, violations, values)
}

// A late property dies rather than returning `false`: a falsified draw would start shrinking, and a defect leaves the
// check at once.
const stopOrEvaluate = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  violations: Violations,
  values: Values<G>,
  meter: DrawMeter,
): Effect.Effect<boolean, Cause.Cause<E>, R> => {
  const late = lateRunOf(meter)
  return late === undefined
    ? countedEvaluation(run, violations, values, meter)
    : dieWithSite(outOfTimeOf(run, meter, late), run.site)
}

const guardedVerdict = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  violations: Violations,
): (values: Values<G>) => Effect.Effect<boolean, Cause.Cause<E>, R> =>
(values) =>
  Effect.flatMap(
    Effect.serviceOption(PropertyDrawMeter),
    (meter) =>
      Option.match(meter, {
        onNone: () => evaluated(run, violations, values),
        onSome: (counting) => stopOrEvaluate(run, violations, values, counting),
      }),
  )

const checkWith = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  violations: Violations,
  options: Arbitrary.CheckOptions,
) => Arbitrary.checkEffect(run.arbitrary, guardedVerdict(run, violations), options)

type CheckResultOf<G extends Gens> = Checked<G>['result']

const isFalsified = Predicate.isTagged('Falsified')

const isReplayMismatch = Predicate.isTagged('ReplayMismatch')

/**
 * A replayed draw whose recorded shrink path no longer replays (`ReplayMismatch`) is re-checked at its root under
 * each failure class, so a root that still falsifies the property refutes it with the root as its counterexample.
 * The classes are tried in order and the check stops at the first that falsifies; when none does, the mismatch
 * stands: the recorded failure no longer reproduces.
 */
const rootCheckOf = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  mismatch: CheckResultOf<G>,
): Effect.Effect<CheckResultOf<G>, never, R> =>
  rootTokensOf(run.options.replay).reduce<Effect.Effect<CheckResultOf<G>, never, R>>(
    (previous, replay): Effect.Effect<CheckResultOf<G>, never, R> =>
      Effect.filterOrElse(
        previous,
        (found) => isFalsified(found),
        () => checkWith({ ...run, observe: noObserve }, newViolations(), { ...run.options, replay }),
      ),
    Effect.succeed(mismatch),
  )

const runCheck = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
): Effect.Effect<Checked<G>, Cause.Cause<NonBooleanVerdict>, R> => {
  const violations = newViolations()
  return checkWith(run, violations, run.options).pipe(
    Effect.filterOrElse((result) => !isReplayMismatch(result), (mismatch) => rootCheckOf(run, mismatch)),
    Effect.map((result) => ({ violations, result })),
  )
}

// A replay that still mismatches after its root re-check no longer reproduces its recorded failure, so it reports
// nothing: the novel draws decide the property (README, "Generator changes").
const reportOf = <G extends Gens>(checked: Checked<G>): string | undefined =>
  isReplayMismatch(checked.result) ? undefined : Arbitrary.formatCheckFailure(checked.result)

const seeded = (seed: number): PropertySeed => Option.getOrThrow(Schema.decodeOption(PropertySeed)(seed))

const runCounted = (runs: number): PropertyRunCount => Option.getOrThrow(Schema.decodeOption(PropertyRunCount)(runs))

const propertyRunOf = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
): PropertyRun => ({
  name: run.name,
  site: run.site ?? null,
  seed: seeded(budget.seed),
  runs: runCounted(budget.runs),
})

const replayEntryOf = (
  text: Option.Option<string>,
  hash: number,
  site: string | undefined,
): Effect.Effect<Option.Option<PropertyReplay>, never, never> =>
  Option.match(text, {
    onNone: () => Effect.succeed(Option.none<PropertyReplay>()),
    onSome: (value) =>
      Option.match(Schema.decodeOption(ReplayChannelFromText)(value), {
        onNone: () => dieWithSite(ReplayUnreadable.make({ text: value }), site),
        onSome: (channel) => Effect.succeed(Option.fromNullishOr(selectReplayEntry({ channel, hash }))),
      }),
  })

const replayedBudget = (budget: Budget, runs: number, seed: number, replay: string | undefined): Budget => {
  const options = replay === undefined ? { ...budget.options, runs, seed } : { ...budget.options, runs, seed, replay }
  return { runs, seed, options }
}

const applyReplayEntry = (budget: Budget, entry: PropertyReplay | undefined): Budget =>
  entry === undefined ? budget : Match.value(entry).pipe(
    Match.tag('Refuted', (refuted) => replayedBudget(budget, refuted.runs, refuted.seed, tokenOfReplay(refuted))),
    Match.tag('Plain', (plain) => replayedBudget(budget, plain.runs, plain.seed, undefined)),
    Match.exhaustive,
  )

const plainFailureReplay = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
): string => plainReplayTextOf({ property: run.identityHash, seed: budget.seed, runs: budget.runs })

const falsifiedReplayOf = <G extends Gens>(checked: Checked<G>): string | undefined => {
  const falsified = falsifiedOf(checked.result)
  return falsified === undefined ? undefined : falsified.replay
}

const refutedReplayText = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  token: string,
): string =>
  Option.getOrElse(
    Option.fromUndefinedOr(
      refutedReplayTextOf({ property: run.identityHash, seed: budget.seed, runs: budget.runs, token }),
    ),
    () => plainFailureReplay(run, budget),
  )

const refutedFailureReplay = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  checked: Checked<G>,
): string => {
  const token = falsifiedReplayOf(checked)
  return token === undefined ? plainFailureReplay(run, budget) : refutedReplayText(run, budget, token)
}

const violationOf = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  checked: Checked<G>,
): NonBooleanVerdict | undefined =>
  checked.violations.kinds.length === 0 ? undefined : NonBooleanVerdict.make({
    property: propertyRunOf(run, budget),
    drawn: witnessOf(checked.violations.drawn),
    returned: [...checked.violations.kinds],
    replay: plainFailureReplay(run, budget),
  })

const isRefuted = <G extends Gens>(checked: Checked<G>): boolean =>
  checked.violations.kinds.length > 0 || reportOf(checked) !== undefined

const dieWithSite = (error: Error, site: string | undefined): Effect.Effect<never, never, never> =>
  Effect.die(withRaisingFrame(error, site))

const shrinkCounted = (shrinks: number): PropertyShrinkCount =>
  Option.getOrThrow(Schema.decodeOption(PropertyShrinkCount)(shrinks))

const countOrNull = (value: number | undefined): PropertyRunCount | null =>
  Option.getOrNull(
    Option.flatMap(Option.fromUndefinedOr(value), (count) => Schema.decodeOption(PropertyRunCount)(count)),
  )

const refutedOf = (
  property: PropertyRun,
  falsified: Arbitrary.Falsified<Opaque, Opaque>,
  replay: string,
): PropertyRefuted =>
  PropertyRefuted.make({
    property,
    counterexample: witnessOf(falsified.shrunkInput),
    shrinks: shrinkCounted(falsified.shrinks),
    replay,
  })

const dieRefuted = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  checked: Checked<G>,
  falsified: Arbitrary.Falsified<Values<G>, Opaque>,
  site: string | undefined,
): Effect.Effect<never, never, never> =>
  dieWithSite(refutedOf(propertyRunOf(run, budget), falsified, refutedFailureReplay(run, budget, checked)), site)

const dieExhausted = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  exhausted: Arbitrary.Exhausted,
  site: string | undefined,
): Effect.Effect<never, never, never> =>
  dieWithSite(
    PropertyExhausted.make({
      property: propertyRunOf(run, budget),
      discards: runCounted(exhausted.discards),
      budget: { runs: runCounted(budget.runs), maxDiscards: countOrNull(budget.options.maxDiscards) },
      replay: plainFailureReplay(run, budget),
    }),
    site,
  )

const dieUncovered = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  classes: ReadonlyArray<CoverageFailure>,
  site: string | undefined,
): Effect.Effect<never, never, never> =>
  dieWithSite(
    CoverageBelowMinimum.make({
      property: propertyRunOf(run, budget),
      classes,
      replay: plainFailureReplay(run, budget),
    }),
    site,
  )

const impostorHolds = <G extends Gens, S extends PropertySubject, E, R>(
  holds: (subject: S, values: Values<G>) => Verdict<E, R>,
  impostor: Impostor<S>,
): (subject: S, values: Values<G>) => Verdict<E, R> =>
(_subject, values) => holds(impostor.impostor, values)

const noObserve = (): void => undefined

const impostorRun = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  propertyBudget: Budget,
  budgets: ReadonlyArray<Budget>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> => {
  const impostor = impostorOf(run.subject)
  const retry: Run<G, S, E, R> = {
    ...run,
    holds: impostorHolds(run.holds, impostor),
    observe: noObserve,
  }
  return Effect.map(
    Effect.forEach(
      budgets,
      (budget) => runCheck({ ...retry, options: budget.options, seed: budget.seed }),
      { concurrency: 1 },
    ),
    (checked) => {
      const verdict: Refutation = {
        refuted: checked.some(isRefuted),
        property: propertyRunOf(retry, propertyBudget),
        identity: run.identityHash,
        frozen: impostor.frozen(),
      }
      run.ledger.record(run.subject, verdict)
    },
  )
}

const gateRun = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  gate: boolean,
  budgets: ReadonlyArray<Budget>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> => gate ? impostorRun(run, budget, budgets) : Effect.void

const finishPassed = <G extends Gens, S extends PropertySubject, E, R>(
  run: Run<G, S, E, R>,
  budget: Budget,
  coverage: CoverageRecorder<G>,
  gate: boolean,
  budgets: ReadonlyArray<Budget>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> => {
  const failures = coverage.judge()
  return failures.length === 0
    ? gateRun(run, budget, gate, budgets)
    : dieUncovered(run, budget, failures, run.site)
}

const falsifiedOf = <G extends Gens>(
  result: Arbitrary.CheckResult<Values<G>, Opaque>,
): Arbitrary.Falsified<Values<G>, Opaque> | undefined => 'replay' in result ? result : undefined

interface StoreContext {
  readonly filepath: string | null
  readonly name: string
  readonly existing: ReadonlyArray<SeedStoreEntry>
  readonly recorded: ReadonlyArray<Budget>
  readonly budget: ProvidedCheckDefaults | undefined
}

const noStore = (name: string): StoreContext => ({
  filepath: null,
  name,
  existing: [],
  recorded: [],
  budget: undefined,
})

const appendWhenRecorded = (
  store: StoreContext,
  candidate: SeedStoreEntry,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Option.match(Option.fromNullishOr(store.filepath), {
    onNone: () => Effect.void,
    onSome: (filepath) =>
      shouldAppendEntry({ existing: store.existing, candidate, budget: store.budget })
        ? appendStoreEntry(filepath, candidate)
        : Effect.void,
  })

const appendThenDie = (
  store: StoreContext,
  candidate: Option.Option<SeedStoreEntry>,
  die: Effect.Effect<never, never, never>,
): Effect.Effect<never, never, FileSystem.FileSystem | Path.Path> =>
  Effect.flatMap(
    Option.match(candidate, {
      onNone: () => Effect.void,
      onSome: (entry) => appendWhenRecorded(store, entry),
    }),
    () => die,
  )

const refutedCandidate = <G extends Gens>(
  store: StoreContext,
  budget: Budget,
  checked: Checked<G>,
): Option.Option<SeedStoreEntry> =>
  Option.flatMap(
    Option.fromNullishOr(falsifiedReplayOf(checked)),
    (token) => refutedEntryOf({ property: store.name, seed: budget.seed, token }),
  )

// A recorded check reports only a falsification or an exhaustion; a pass, or a recorded failure that no longer
// reproduces (a `ReplayMismatch` the root re-check left standing), reports nothing and the novel draws decide.
const recordedReport = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  run: Run<G, S, E, R>,
  budget: Budget,
  checked: Checked<G>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> =>
  Match.value(checked.result).pipe(
    Match.tag('Falsified', (falsified) => dieRefuted(run, budget, checked, falsified, registration.site)),
    Match.tag('Exhausted', (exhausted) => dieExhausted(run, budget, exhausted, registration.site)),
    Match.orElse(() => Effect.void),
  )

const settleRecorded = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  run: Run<G, S, E, R>,
  budget: Budget,
  checked: Checked<G>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> =>
  Option.match(Option.fromNullishOr(violationOf(run, budget, checked)), {
    onNone: () => recordedReport(registration, run, budget, checked),
    onSome: (violation) => dieWithSite(violation, registration.site),
  })

const settleRefuted = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  run: Run<G, S, E, R>,
  budget: Budget,
  coverage: CoverageRecorder<G>,
  checked: Checked<G>,
  store: StoreContext,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R | FileSystem.FileSystem | Path.Path> =>
  Match.value(checked.result).pipe(
    Match.tag('Falsified', (falsified) =>
      appendThenDie(
        store,
        refutedCandidate(store, budget, checked),
        dieRefuted(run, budget, checked, falsified, registration.site),
      )),
    Match.tag(
      'Exhausted',
      (exhausted) => appendThenDie(store, Option.none(), dieExhausted(run, budget, exhausted, registration.site)),
    ),
    Match.orElse(() => finishPassed(run, budget, coverage, registration.gate, [...store.recorded, budget])),
  )

const settle = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  run: Run<G, S, E, R>,
  budget: Budget,
  coverage: CoverageRecorder<G>,
  checked: Checked<G>,
  store: StoreContext,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R | FileSystem.FileSystem | Path.Path> =>
  Option.match(Option.fromNullishOr(violationOf(run, budget, checked)), {
    onNone: () => settleRefuted(registration, run, budget, coverage, checked, store),
    onSome: (violation) =>
      appendThenDie(
        store,
        nonBooleanEntryOf({ property: store.name, seed: budget.seed, runs: budget.runs }),
        dieWithSite(violation, registration.site),
      ),
  })

const readStoreEntries = (
  file: string,
  site: string | undefined,
): Effect.Effect<ReadonlyArray<SeedStoreEntry>, never, FileSystem.FileSystem> =>
  Effect.flatMap(readStoreLines(file), (lines) => {
    const decoded = decodeStoreLines(file, lines)
    return Result.isSuccess(decoded) ? Effect.succeed(decoded.success) : dieWithSite(decoded.failure, site)
  })

const readTaskStore = (
  task: PropertyTask,
  site: string | undefined,
): Effect.Effect<ReadonlyArray<SeedStoreEntry>, never, FileSystem.FileSystem | Path.Path> =>
  Option.match(Option.fromNullishOr(task.filepath), {
    onNone: () => Effect.succeed([]),
    onSome: (testFile) => Effect.flatMap(storeFileOf(testFile), (file) => readStoreEntries(file, site)),
  })

const recordedBudgets = (
  entries: ReadonlyArray<SeedStoreEntry>,
  baseBudget: Budget,
  hash: number,
): ReadonlyArray<Budget> =>
  entries.flatMap((stored) =>
    Option.match(storedReplayEntryOf(stored, hash), {
      onNone: () => [],
      onSome: (entry) => [applyReplayEntry(baseBudget, entry)],
    })
  )

const checkOf = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  budget: Budget,
  observe: (values: Values<G>) => void,
  identityHash: number,
): Run<G, S, E, R> => ({
  name: registration.name,
  lane: registration.lane,
  subject: registration.spec.subject,
  holds: registration.holds,
  arbitrary,
  observe,
  options: budget.options,
  seed: budget.seed,
  identityHash,
  site: registration.site,
  ledger: registration.runtime.ledgerFor(registration.file),
})

const runRecordedChecks = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  hash: number,
  recorded: ReadonlyArray<Budget>,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> =>
  Effect.forEach(
    recorded,
    (budget) => {
      const run = checkOf(registration, arbitrary, budget, noObserve, hash)
      return Effect.flatMap(runCheck(run), (checked) => settleRecorded(registration, run, budget, checked))
    },
    { concurrency: 1, discard: true },
  )

const replayRun = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  baseBudget: Budget,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  hash: number,
  entry: PropertyReplay,
  text: string,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R | FileSystem.FileSystem | Path.Path> => {
  const budget = applyReplayEntry(baseBudget, entry)
  const coverage = makeCoverage(registration.spec.cover, arbitrary, budget.seed)
  const run = checkOf(registration, arbitrary, budget, coverage.observe, hash)
  return Effect.flatMap(runCheck(run), (checked) =>
    isReplayMismatch(checked.result)
      ? dieWithSite(
        ReplayNoLongerReproduces.make({ property: propertyRunOf(run, budget), replay: text }),
        registration.site,
      )
      : settle(registration, run, budget, coverage, checked, noStore(registration.name)))
}

const storeRun = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  task: PropertyTask,
  baseBudget: Budget,
  arbitrary: Arbitrary.Arbitrary<Values<G>>,
  hash: number,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R | FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function*() {
    const entries = yield* readTaskStore(task, registration.site)
    const existing = entriesForProperty(entries, task.identity.name)
    const recorded = recordedBudgets(existing, baseBudget, hash)
    yield* runRecordedChecks(registration, arbitrary, hash, recorded)
    const coverage = makeCoverage(registration.spec.cover, arbitrary, baseBudget.seed)
    const run = checkOf(registration, arbitrary, baseBudget, coverage.observe, hash)
    const checked = yield* runCheck(run)
    yield* settle(registration, run, baseBudget, coverage, checked, {
      filepath: task.filepath,
      name: task.identity.name,
      existing,
      recorded,
      budget: task.budget,
    })
  })

// Loaded on first use: the Node file system module reads `process` when it evaluates, so a
// static import would break every browser test that merely imports the runner.
const propertyPlatform = Layer.unwrap(
  Effect.gen(function*() {
    const fileSystem = yield* Effect.promise(() => import('@effect/platform-node/NodeFileSystem'))
    const path = yield* Effect.promise(() => import('@effect/platform-node/NodePath'))
    return Layer.merge(fileSystem.layer, path.layer)
  }),
)

// A test that provides `PropertyConfig` itself runs under its settings; every other run reads its environment.
const settingsFromEnvironment: Effect.Effect<PropertySettings> = Effect.service(PropertyConfig).pipe(
  Effect.provide(PropertyConfig.layer),
  Effect.orDie,
)

const propertySettings: Effect.Effect<PropertySettings> = Effect.serviceOption(PropertyConfig).pipe(
  Effect.flatMap((provided) =>
    Option.match(provided, {
      onSome: (settings): Effect.Effect<PropertySettings> => Effect.succeed(settings),
      onNone: () => settingsFromEnvironment,
    })
  ),
)

const budgetedTask = (task: PropertyTask, settings: PropertySettings): PropertyTask => ({
  ...task,
  budget: withSeedOverride(task.budget ?? tierBudgetOf(settings, providedCommit()), settings),
})

const meterRun = (meter: DrawMeter | undefined, run: MeteredRun): void => {
  if (meter !== undefined) meter.run = run
}

const finish = (meter: DrawMeter): Effect.Effect<void> =>
  Effect.sync(() => {
    meter.finished = true
  })

const metered = (meter: DrawMeter | undefined) => <A, E, R>(self: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  meter === undefined
    ? self
    : self.pipe(Effect.ensuring(finish(meter)), Effect.provideService(PropertyDrawMeter, meter))

const program = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
  task: PropertyTask,
): Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, R> =>
  Effect.provide(
    Effect.gen(function*() {
      const settings = yield* propertySettings
      const budgeted = budgetedTask(task, settings)
      const fresh = (yield* Random.nextInt) >>> 0
      const baseBudget = resolveBudget(registration.name, registration.spec, budgeted, fresh, settings)
      meterRun(task.meter, {
        property: registration.name,
        tier: settings.tier,
        runs: baseBudget.runs,
        seed: baseBudget.seed,
      })
      const hash = identityHash(task.identity)
      const replayText = settings.replay
      const entry = Option.getOrUndefined(yield* replayEntryOf(replayText, hash, registration.site))
      const arbitrary = arbitraryOf(registration.spec.of)
      yield* Option.match(Option.fromNullishOr(entry), {
        onNone: () => storeRun(registration, budgeted, baseBudget, arbitrary, hash),
        onSome: (replay) => replayRun(registration, baseBudget, arbitrary, hash, replay, Option.getOrThrow(replayText)),
      })
    }).pipe(metered(task.meter)),
    propertyPlatform,
  )

const programOf = <G extends Gens, S extends PropertySubject, E, R>(
  registration: Registration<G, S, E, R>,
): (task: PropertyTask) => Effect.Effect<void, Cause.Cause<NonBooleanVerdict>, never> =>
(task) => {
  if (registration.exempt !== undefined) {
    registration.runtime.ledgerFor(registration.file).recordExempt(registration.exempt.name, registration.exempt.kind)
  }
  return registration.runtime.provide(program(registration, task))
}

const isSelfModel = <G extends Gens, A>(subject: LawSubject<G, A>, oracle: LawSubject<G, A>): boolean =>
  Object.is(subject, oracle)

/**
 * The property surface over one runtime: `prop`, `effectProp`, and the R13 law kinds routed through the gate.
 *
 * @internal
 */
export const makeProperty = <R>(runtime: PropertyRuntime<R>): PropApi<R> => {
  const body = <G extends Gens, S extends PropertySubject, E>(
    name: string,
    spec: PropertySpec<G, S, number>,
    holds: (subject: S, values: Values<G>) => Verdict<E, R>,
    lane: Lane,
    gate: boolean,
    exempt?: { readonly name: string; readonly kind: string },
  ): void => {
    const registration: Registration<G, S, E, R> = {
      runtime,
      name,
      spec,
      holds,
      lane,
      gate,
      site: callFrame(),
      file: runtime.filepath(),
      exempt,
    }
    runtime.register(name, programOf(registration))
  }

  const refuseSelfModel = (name: string): void => {
    const site = callFrame()
    runtime.register(name, (_task) => dieWithSite(SelfModelLaw.make({ law: name, site: site ?? null }), site))
  }

  const judged = <G extends Gens, S extends PropertySubject, N extends number>(
    name: string,
    spec: PropertySpec<G, S, N>,
    holds: (subject: S, values: Values<G>) => boolean,
  ): void => body(name, spec, holds, 'sync', true)

  const exempted = <G extends Gens, S extends PropertySubject, N extends number>(
    name: string,
    spec: PropertySpec<G, S, N>,
    holds: (subject: S, values: Values<G>) => boolean,
    kind: LawKind,
  ): void => {
    body(`${name} [exempt: ${kind}]`, spec, holds, 'sync', false, { name, kind })
  }

  const model = <G extends Gens, A, N extends number, S extends LawSubject<G, A>>(
    name: string,
    spec: PropertySpec<G, S, N>,
    oracle: LawSubject<G, A>,
  ): void => isSelfModel(spec.subject, oracle) ? refuseSelfModel(name) : judged(name, spec, modelHolds(oracle))

  const idempotent = <G extends Gens, N extends number, S extends (value: ElementValues<G>) => ElementValues<G>>(
    name: string,
    spec: PropertySpec<G, S, N>,
  ): void => exempted(name, spec, idempotentHolds<G>(), 'idempotent')

  const deterministic = <G extends Gens, A, N extends number, S extends LawSubject<G, A>>(
    name: string,
    spec: PropertySpec<G, S, N>,
  ): void => exempted(name, spec, deterministicHolds(), 'deterministic')

  const law: LawApi = {
    model,
    metamorphic: (name, spec, relation) => judged(name, spec, metamorphicHolds(relation)),
    roundTrip: (name, spec, decode) => judged(name, spec, roundTripHolds(decode)),
    invariant: (name, spec, holds) => judged(name, spec, invariantHolds(holds)),
    idempotent,
    deterministic,
  }

  return {
    prop: (name, spec, holds) => body(name, spec, holds, 'sync', true),
    effectProp: (name, spec, holds) => body(name, spec, holds, 'effect', true),
    law,
  }
}
