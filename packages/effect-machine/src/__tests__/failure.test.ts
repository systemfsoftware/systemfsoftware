import { Failure } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as Cause from 'effect/Cause'
import * as Effect from 'effect/Effect'
import * as ErrorReporter from 'effect/ErrorReporter'
import * as Exit from 'effect/Exit'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'

class ImpossibleState extends Failure.Defect('ImpossibleState', {}) {}

const collectReports = () => {
  const severities: Array<string> = []
  const errors: Array<Error> = []
  const reporter = ErrorReporter.make((report) => {
    severities.push(report.severity)
    errors.push(report.error)
  })
  return { reporter: ErrorReporter.layer([reporter]), severities, errors }
}
const reportedError = (reports: ReturnType<typeof collectReports>): Error =>
  Option.getOrThrow(Option.fromNullishOr(reports.errors[0]))

describe('Failure', (it) => {
  it('Should_MarkADeclaredDefectFatalAndKeepItAsTheDefect_When_TheEffectDies', function*({ expect }) {
    const defect = ImpossibleState.make({ message: 'settled without an outcome' })
    const exit = yield* Effect.exit(Failure.die(defect))
    const defectFromExit = Exit.match(exit, {
      onFailure: (cause) =>
        Result.match(Cause.findDie(cause), {
          onFailure: () => null,
          onSuccess: (reason) => reason.defect,
        }),
      onSuccess: () => null,
    })

    yield* expect(defectFromExit).toBe(defect)
    yield* expect(ErrorReporter.getSeverity(defect)).toBe('Fatal')
  })

  it('Should_RenderTheDeclaredDefectTagAndMessage_When_TheCauseIsPretty', function*({ expect }) {
    const defect = ImpossibleState.make({ message: 'settled without an outcome' })
    const exit = yield* Effect.exit(Failure.die(defect))
    const text = Exit.match(exit, {
      onFailure: (cause) => Cause.pretty(cause),
      onSuccess: () => '',
    })

    yield* expect(text).toContain('ImpossibleState')
    yield* expect(text).toContain('settled without an outcome')
  })

  it('Should_WrapATypedFailureInAPortError_When_ThePortErrorHoldsTheCause', function*({ expect }) {
    const source = 'storage read failed'
    const result = yield* Effect.fail(source).pipe(
      Failure.wrap((cause) => ({ cause })),
      Effect.flip,
    )

    yield* expect(result).toEqual({ cause: source })
  })

  it('Should_KeepInterruptionsAndDefects_When_Wrapping', function*({ expect }) {
    const interrupted = yield* Effect.exit(
      Effect.interrupt.pipe(Failure.wrap(() => ({ cause: 'unreachable' }))),
    )
    const interruptedKind = Exit.match(interrupted, {
      onFailure: (cause) =>
        Result.match(Cause.findInterrupt(cause), {
          onFailure: () => 'none',
          onSuccess: () => 'interrupt',
        }),
      onSuccess: () => 'success',
    })
    const defect = ImpossibleState.make({ message: 'settled without an outcome' })
    const died = yield* Effect.exit(
      Failure.die(defect).pipe(Failure.wrap(() => ({ cause: 'unreachable' }))),
    )
    const diedKind = Exit.match(died, {
      onFailure: (cause) =>
        Result.match(Cause.findDie(cause), {
          onFailure: () => 'none',
          onSuccess: () => 'die',
        }),
      onSuccess: () => 'success',
    })

    yield* expect(interruptedKind).toBe('interrupt')
    yield* expect(diedKind).toBe('die')
  })

  it('Should_ReportABestEffortFailureOnceAtWarn_When_TheFailureHasAttributes', function*({ expect }) {
    const original = Object.assign(new Error('cache write failed'), {
      [ErrorReporter.severity]: 'Error' as const,
      [ErrorReporter.attributes]: { cache: 'local' },
    })
    const reports = collectReports()
    const result = yield* Effect.fail(original).pipe(
      Failure.bestEffort('refresh the cache'),
      Effect.provide(reports.reporter),
    )
    const error = reportedError(reports)

    yield* expect(result).toBeUndefined()
    yield* expect(reports.severities).toEqual(['Warn'])
    yield* expect(reports.errors.length).toEqual(1)
    yield* expect(error.message).toContain('refresh the cache')
    yield* expect(error.cause).toBe(original)
    yield* expect(ErrorReporter.getSeverity(error)).toBe('Warn')
    yield* expect(ErrorReporter.getAttributes(error)).toEqual({
      cache: 'local',
      operation: 'refresh the cache',
    })
  })

  it('Should_ReturnTheFallbackAndReportABestEffortFailure_When_TheOperationFails', function*({ expect }) {
    const original = new Error('telemetry send failed')
    const reports = collectReports()
    const result = yield* Effect.fail(original).pipe(
      Failure.bestEffortOr('send telemetry', 'fallback'),
      Effect.provide(reports.reporter),
    )
    const error = reportedError(reports)

    yield* expect(result).toBe('fallback')
    yield* expect(reports.severities).toEqual(['Warn'])
    yield* expect(reports.errors.length).toEqual(1)
    yield* expect(error.message).toContain('send telemetry')
    yield* expect(ErrorReporter.getAttributes(error)).toMatchObject({ operation: 'send telemetry' })
  })

  it('Should_KeepAnIgnoredFailureIgnored_When_BestEffortFails', function*({ expect }) {
    const original = Object.assign(new Error('cache write failed'), {
      [ErrorReporter.ignore]: true as const,
    })
    const reports = collectReports()
    const result = yield* Effect.fail(original).pipe(
      Failure.bestEffort('refresh the cache'),
      Effect.provide(reports.reporter),
    )

    yield* expect(result).toBeUndefined()
    yield* expect(reports.severities).toEqual([])
    yield* expect(reports.errors).toEqual([])
  })

  it('Should_PassInterruptionThroughBestEffort_When_TheWorkIsInterrupted', function*({ expect }) {
    const reports = collectReports()
    const exit = yield* Effect.exit(
      Effect.interrupt.pipe(
        Failure.bestEffort('refresh the cache'),
        Effect.provide(reports.reporter),
      ),
    )
    const interruptedKind = Exit.match(exit, {
      onFailure: (cause) =>
        Result.match(Cause.findInterrupt(cause), {
          onFailure: () => 'none',
          onSuccess: () => 'interrupt',
        }),
      onSuccess: () => 'success',
    })

    yield* expect(interruptedKind).toBe('interrupt')
    yield* expect(reports.severities).toEqual([])
    yield* expect(reports.errors).toEqual([])
  })
})
