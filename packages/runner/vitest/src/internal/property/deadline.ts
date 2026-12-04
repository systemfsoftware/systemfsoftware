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
export interface MachineGauges {
  readonly cpuMs: () => number | null
  readonly cpuPressure: () => number | null
  readonly memoryPressure: () => number | null
  readonly cpuTicks: () => CpuTicks | null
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
}

interface Gauging {
  readonly gauges: MachineGauges
  readonly start: GaugeStart
}

const startGauging = (gauges: MachineGauges): Gauging => ({
  gauges,
  start: { cpuMs: gauges.cpuMs(), ticks: gauges.cpuTicks() },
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
  '@systemfsoftware/vitest/PropertyDrawMeter',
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

const stealOver = (steal: number, total: number): number | null => total > 0 ? steal / total : null

const stealSince = (end: CpuTicks, start: CpuTicks | null): number | null =>
  start === null ? null : stealOver(end.steal - start.steal, end.total - start.total)

const stealShareOf = (end: CpuTicks | null, start: CpuTicks | null): number | null =>
  end === null ? null : stealSince(end, start)

const readLoad = (gauging: Gauging): RunnerLoad => ({
  cpuMs: sinceStart(gauging.gauges.cpuMs(), gauging.start.cpuMs),
  cpuPressure: gauging.gauges.cpuPressure(),
  memoryPressure: gauging.gauges.memoryPressure(),
  stealShare: stealShareOf(gauging.gauges.cpuTicks(), gauging.start.ticks),
})

const loadOf = (gauging: Gauging | undefined): RunnerLoad => gauging === undefined ? unknownLoad : readLoad(gauging)

const factsOf = (meter: DrawMeter, run: MeteredRun): OutOfTimeFacts => ({
  ...run,
  localRuns: tierRunsOf('local'),
  tierRuns: tierRunsOf(run.tier),
  draws: meter.draws,
  elapsedMs: elapsedOf(meter),
  timeoutMs: meter.clock.timeoutMs,
  load: loadOf(meter.gauging),
})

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
