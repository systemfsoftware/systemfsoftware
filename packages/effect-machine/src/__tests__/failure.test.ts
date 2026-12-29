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

const causeMessageOf = (error: Error): string | null => {
  const cause = error.cause
  return cause instanceof Error ? cause.message : null
}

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

    yield* expect({
      keepsDefect: defectFromExit === defect,
      severity: ErrorReporter.getSeverity(defect),
    }).toEqual({
      keepsDefect: true,
      severity: 'Fatal',
    })
  })

  it('Should_RenderTheDeclaredDefectTagAndMessage_When_TheCauseIsPretty', function*({ expect }) {
    const defect = ImpossibleState.make({ message: 'settled without an outcome' })
    const exit = yield* Effect.exit(Failure.die(defect))
    const text = Exit.match(exit, {
      onFailure: (cause) => Cause.pretty(cause),
      onSuccess: () => '',
    })

    yield* expect({
      namesTheTag: text.includes('ImpossibleState'),
      namesTheMessage: text.includes('settled without an outcome'),
    }).toEqual({
      namesTheTag: true,
      namesTheMessage: true,
    })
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

    yield* expect({
      interruptedKind,
      diedKind,
    }).toEqual({
      interruptedKind: 'interrupt',
      diedKind: 'die',
    })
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

    yield* expect({
      returnedUndefined: result === undefined,
      severities: reports.severities,
      reportCount: reports.errors.length,
      messageNamesOperation: error.message.includes('refresh the cache'),
      causeMessage: causeMessageOf(error),
      severity: ErrorReporter.getSeverity(error),
      attributes: ErrorReporter.getAttributes(error),
    }).toEqual({
      returnedUndefined: true,
      severities: ['Warn'],
      reportCount: 1,
      messageNamesOperation: true,
      causeMessage: 'cache write failed',
      severity: 'Warn',
      attributes: {
        cache: 'local',
        operation: 'refresh the cache',
      },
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

    yield* expect({
      result,
      severities: reports.severities,
      reportCount: reports.errors.length,
      messageNamesOperation: error.message.includes('send telemetry'),
      attributes: ErrorReporter.getAttributes(error),
    }).toMatchObject({
      result: 'fallback',
      severities: ['Warn'],
      reportCount: 1,
      messageNamesOperation: true,
      attributes: { operation: 'send telemetry' },
    })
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

    yield* expect({
      returnedUndefined: result === undefined,
      severities: reports.severities,
      errors: reports.errors,
    }).toEqual({
      returnedUndefined: true,
      severities: [],
      errors: [],
    })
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

    yield* expect({
      interruptedKind,
      severities: reports.severities,
      errors: reports.errors,
    }).toEqual({
      interruptedKind: 'interrupt',
      severities: [],
      errors: [],
    })
  })
})
