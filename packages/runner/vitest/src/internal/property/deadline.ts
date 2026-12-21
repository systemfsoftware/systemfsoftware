import { Context, Function } from 'effect'
import { tierRunsOf } from './budget.js'
import type { PropertyTier } from './budget.schema.js'
import { type OutOfTimeFacts, outOfTimeText, type RunnerLoad, unknownLoad } from './error.schema.js'

/** @internal */
export interface CpuTicks {
  readonly steal: number
  readonly total: number
}

/** @internal */
export interface StallTotals {
  readonly cpuSomeUs: number | null
  readonly memorySomeUs: number | null
  readonly memoryFullUs: number | null
}

/** @internal */
export interface MachineGauges {
  readonly cpuMs: () => number | null
  readonly cpuTicks: () => CpuTicks | null
  readonly stalls: () => StallTotals
}

/** @internal */
export interface DrawClock {
  readonly timeoutMs: number
  readonly now: () => number
  readonly gauges?: MachineGauges
}

interface GaugeStart {
  readonly cpuMs: number | null
  readonly ticks: CpuTicks | null
  readonly stalls: StallTotals
}

interface Gauging {
  readonly gauges: MachineGauges
  readonly start: GaugeStart
}

const startGauging = (gauges: MachineGauges): Gauging => ({
  gauges,
  start: { cpuMs: gauges.cpuMs(), ticks: gauges.cpuTicks(), stalls: gauges.stalls() },
})

/** @internal */
export interface MeteredRun {
  readonly property: string
  readonly tier: PropertyTier
  readonly runs: number
  readonly seed: number
}

/** @internal */
export interface DrawMeter {
  readonly clock: DrawClock
  readonly startedAt: number
  readonly gauging: Gauging | undefined
  draws: number
  run: MeteredRun | undefined
  finished: boolean
  abandoned: OutOfTimeFacts | undefined
}

/** @internal */
export class PropertyDrawMeter extends Context.Service<PropertyDrawMeter, DrawMeter>()(
  '@systemfsoftware/vitest/internal/property/deadline/PropertyDrawMeter',
) {}

const SHARE_OF_TIMEOUT_BEFORE_STOPPING = 0.9

/** @internal */
export const makeDrawMeter = (clock: DrawClock): DrawMeter => ({
  clock,
  startedAt: clock.now(),
  gauging: clock.gauges === undefined ? undefined : startGauging(clock.gauges),
  draws: 0,
  run: undefined,
  finished: false,
  abandoned: undefined,
})

const hasTimeout = (timeoutMs: number): boolean => Number.isFinite(timeoutMs) && timeoutMs > 0

const elapsedOf = (meter: DrawMeter): number => meter.clock.now() - meter.startedAt

const isLate = (meter: DrawMeter): boolean =>
  hasTimeout(meter.clock.timeoutMs) &&
  elapsedOf(meter) >= meter.clock.timeoutMs * SHARE_OF_TIMEOUT_BEFORE_STOPPING

/** @internal */
export const lateRunOf = (meter: DrawMeter): MeteredRun | undefined => isLate(meter) ? meter.run : undefined

const lessKnown = (end: number, start: number | null): number | null => start === null ? null : end - start

const sinceStart = (end: number | null, start: number | null): number | null =>
  end === null ? null : lessKnown(end, start)

const shareOver = (part: number, whole: number): number | null => whole > 0 ? part / whole : null

const shareOfSpan = (part: number | null, whole: number): number | null => part === null ? null : shareOver(part, whole)

const stealSince = (end: CpuTicks, start: CpuTicks | null): number | null =>
  start === null ? null : shareOver(end.steal - start.steal, end.total - start.total)

const stealShareOf = (end: CpuTicks | null, start: CpuTicks | null): number | null =>
  end === null ? null : stealSince(end, start)

const MICROSECONDS_PER_MILLISECOND = 1000

const stallShareOf = (end: number | null, start: number | null, elapsedMs: number): number | null =>
  shareOfSpan(sinceStart(end, start), elapsedMs * MICROSECONDS_PER_MILLISECOND)

const readLoad = (gauging: Gauging, elapsedMs: number): RunnerLoad => {
  const stalls = gauging.gauges.stalls()
  return {
    cpuMs: sinceStart(gauging.gauges.cpuMs(), gauging.start.cpuMs),
    cpuStall: stallShareOf(stalls.cpuSomeUs, gauging.start.stalls.cpuSomeUs, elapsedMs),
    memoryStall: stallShareOf(stalls.memorySomeUs, gauging.start.stalls.memorySomeUs, elapsedMs),
    memoryFullStall: stallShareOf(stalls.memoryFullUs, gauging.start.stalls.memoryFullUs, elapsedMs),
    stealShare: stealShareOf(gauging.gauges.cpuTicks(), gauging.start.ticks),
  }
}

const loadOf = (gauging: Gauging | undefined, elapsedMs: number): RunnerLoad =>
  gauging === undefined ? unknownLoad : readLoad(gauging, elapsedMs)

const factsOf = (meter: DrawMeter, run: MeteredRun): OutOfTimeFacts => {
  const elapsedMs = elapsedOf(meter)
  return {
    ...run,
    localRuns: tierRunsOf('local'),
    tierRuns: tierRunsOf(run.tier),
    draws: meter.draws,
    elapsedMs,
    timeoutMs: meter.clock.timeoutMs,
    load: loadOf(meter.gauging, elapsedMs),
  }
}

const startedRunOf = (meter: DrawMeter): MeteredRun | undefined => meter.finished ? undefined : meter.run

/** @internal */
export const outOfTimeFactsOf: {
  (meter: DrawMeter, run: MeteredRun): OutOfTimeFacts
  (run: MeteredRun): (meter: DrawMeter) => OutOfTimeFacts
} = Function.dual(2, factsOf)

const unfinishedFactsOf = (meter: DrawMeter): OutOfTimeFacts | undefined => {
  const run = startedRunOf(meter)
  return run === undefined ? undefined : factsOf(meter, run)
}

/** @internal */
export const noteAbandoned = (meter: DrawMeter): void => {
  meter.abandoned = unfinishedFactsOf(meter)
}

/** @internal */
export interface ReportedError {
  message: string
  stack?: string | undefined
}

const rewrite = (error: ReportedError, text: string): void => {
  error.stack = error.stack?.replace(error.message, text)
  error.message = text
}

const explain = (errors: ReadonlyArray<ReportedError>, meter: DrawMeter): void => {
  const facts = meter.abandoned
  if (facts === undefined) return
  errors.slice(0, 1).forEach((error) => rewrite(error, outOfTimeText(facts)))
}

/** @internal */
export const explainAbandoned: {
  (errors: ReadonlyArray<ReportedError>, meter: DrawMeter): void
  (meter: DrawMeter): (errors: ReadonlyArray<ReportedError>) => void
} = Function.dual(2, explain)
