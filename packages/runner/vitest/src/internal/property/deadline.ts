import { Context, Function } from 'effect'
import { tierRunsOf } from './budget.js'
import type { PropertyTier } from './budget.schema.js'
import { type OutOfTimeFacts, outOfTimeText } from './error.schema.js'

/** @internal */
export interface DrawClock {
  readonly timeoutMs: number
  readonly now: () => number
}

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

const factsOf = (meter: DrawMeter, run: MeteredRun): OutOfTimeFacts => ({
  ...run,
  localRuns: tierRunsOf('local'),
  tierRuns: tierRunsOf(run.tier),
  draws: meter.draws,
  elapsedMs: elapsedOf(meter),
  timeoutMs: meter.clock.timeoutMs,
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
