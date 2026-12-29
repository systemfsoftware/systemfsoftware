import { Failure } from '@systemfsoftware/effect-machine'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import * as Exit from 'effect/Exit'
import * as S from 'effect/Schema'
import { describe, expect, it } from 'vitest'

class ImpossibleState extends Failure.Defect('ImpossibleState', {
  detail: S.String,
}) {}

class PortError extends S.TaggedError<PortError>()('PortError', {
  cause: S.Unknown,
}) {}

const collectReports = () => {
  const severities: Array<string> = []
  const causes: Array<Cause.Cause<unknown>> = []
  const reporter = ErrorReporter.make((report) => {
    severities.push(report.severity)
    causes.push(report.cause)
  })
  return { reporter: ErrorReporter.layer([reporter]), severities, causes }
}

describe('Failure', () => {
  it('marks a declared defect fatal and keeps it as the defect', async () => {
    const defect = new ImpossibleState({ detail: 'settled without an outcome' })
    const exit = await Effect.runPromiseExit(Failure.die(defect))

    expect(ErrorReporter.getSeverity(defect)).toBe('Fatal')
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) {
      const reason = exit.cause.reasons.find(Cause.isDieReason)
      expect(reason?.defect).toBe(defect)
    }
  })

  it('encodes JSON text for a plain JSON value', () => {
    expect(Failure.encodeJson({ detail: 'x', values: [1, true, null] })).toBe(
      '{"detail":"x","values":[1,true,null]}',
    )
    expect(Failure.encodeJson('line\n"quote"\\')).toBe('"line\\n\\"quote\\"\\\\"')
  })

  it('wraps a typed failure in a port error that holds the original as cause', async () => {
    const source = 'storage read failed'
    const result = await Effect.runPromise(
      Effect.flip(Failure.wrap(Effect.fail(source), (cause) => new PortError({ cause }))),
    )

    expect(result.cause).toBe(source)
  })

  it('keeps interruptions and defects when wrapping', async () => {
    const interrupted = await Effect.runPromiseExit(
      Failure.wrap(Effect.interrupt, () => new PortError({ cause: 'unreachable' })),
    )
    const defect = new ImpossibleState({ detail: 'settled without an outcome' })
    const died = await Effect.runPromiseExit(
      Failure.wrap(Failure.die(defect), () => new PortError({ cause: 'unreachable' })),
    )

    expect(Exit.isFailure(interrupted)).toBe(true)
    if (Exit.isFailure(interrupted)) expect(Cause.hasInterruptsOnly(interrupted.cause)).toBe(true)
    expect(Exit.isFailure(died)).toBe(true)
    if (Exit.isFailure(died)) expect(Cause.hasDies(died.cause)).toBe(true)
  })

  it('reports a best-effort failure once at Warn with its operation and kept attributes', async () => {
    const original = Object.assign(new Error('cache write failed'), {
      [ErrorReporter.severity]: 'Error' as const,
      [ErrorReporter.attributes]: { cache: 'local' },
    })
    const reports = collectReports()
    const result = await Effect.runPromise(
      Failure.bestEffort('refresh the cache')(Effect.fail(original)).pipe(Effect.provide(reports.reporter)),
    )
    const reason = reports.causes[0]?.reasons.find(Cause.isFailReason)

    expect(result).toBeUndefined()
    expect(reports.severities).toEqual(['Warn'])
    expect(reports.causes).toHaveLength(1)
    expect(reason?.error).toBeInstanceOf(Error)
    if (reason !== undefined && reason.error instanceof Error) {
      expect(reason.error.message).toContain('refresh the cache')
      expect(reason.error.cause).toBe(original)
      expect(ErrorReporter.getSeverity(reason.error)).toBe('Warn')
      expect(ErrorReporter.getAttributes(reason.error)).toEqual({
        cache: 'local',
        operation: 'refresh the cache',
      })
    }
  })

  it('returns the fallback and reports a best-effort failure once at Warn', async () => {
    const original = new Error('telemetry send failed')
    const reports = collectReports()
    const result = await Effect.runPromise(
      Failure.bestEffortOr('send telemetry', 'fallback')(Effect.fail(original)).pipe(
        Effect.provide(reports.reporter),
      ),
    )
    const reason = reports.causes[0]?.reasons.find(Cause.isFailReason)

    expect(result).toBe('fallback')
    expect(reports.severities).toEqual(['Warn'])
    expect(reports.causes).toHaveLength(1)
    if (reason !== undefined && reason.error instanceof Error) {
      expect(reason.error.message).toContain('send telemetry')
      expect(ErrorReporter.getAttributes(reason.error)).toMatchObject({ operation: 'send telemetry' })
    }
  })

  it('keeps an ignored failure ignored in best effort', async () => {
    const original = Object.assign(new Error('cache write failed'), {
      [ErrorReporter.ignore]: true as const,
    })
    const reports = collectReports()
    const result = await Effect.runPromise(
      Failure.bestEffort('refresh the cache')(Effect.fail(original)).pipe(Effect.provide(reports.reporter)),
    )

    expect(result).toBeUndefined()
    expect(reports.severities).toEqual([])
    expect(reports.causes).toEqual([])
  })

  it('passes interruption through best effort without reporting', async () => {
    const reports = collectReports()
    const exit = await Effect.runPromiseExit(
      Failure.bestEffort('refresh the cache')(Effect.interrupt).pipe(Effect.provide(reports.reporter)),
    )

    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true)
    expect(reports.severities).toEqual([])
    expect(reports.causes).toEqual([])
  })
})
