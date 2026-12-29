import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { ERROR_LINE_QUESTION } from '../error-propagation.config.js'
import { noLostCause } from '../no-lost-cause.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      lang: 'ts',
    },
  },
})

const CALLBACK_TYPED_CALL =
  `keep the cause with Failure.wrap(operation, (error) => new <PortError>({ cause: error })), use Failure.bestEffort('operation')(effect) or Failure.bestEffortOr('operation', fallback)(effect) for acceptable loss, or decide one named error with Effect.catchTag("NamedError", (error) => ...)`
const IGNORE_TYPED_CALL =
  "use Failure.bestEffort('operation')(effect) for acceptable loss, or Failure.wrap(operation, (error) => new <PortError>({ cause: error })) to keep the cause"
const OR_ELSE_TYPED_CALL =
  "use Failure.bestEffortOr('operation', fallback)(effect) for acceptable loss, or Failure.wrap(operation, (error) => new <PortError>({ cause: error })) to keep the cause"
const OPTION_TYPED_CALL =
  "report the failure with Effect.tapError((error) => ErrorReporter.report(Cause.fail(error))) before Effect.option, or use Failure.bestEffort('operation')(effect) for acceptable loss"

const error = (found: string, typedCall: string) => ({
  messageId: 'lostCause',
  data: { found, question: ERROR_LINE_QUESTION, typedCall },
})

ruleTester.run('no-lost-cause', noLostCause, {
  valid: [
    {
      name: 'Should_Pass_When_CatchTagDecidesAKnownError',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catchTag('PortError', (error) => Effect.fail(error)),
        )
      `,
    },
    {
      name: 'Should_Pass_When_CatchTagDoesNotInspectTheError',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catchTag('PortError', () => Effect.succeed(0)),
        )
      `,
    },
    {
      name: 'Should_Pass_When_CatchReturnsAnErrorWithTheCause',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catch((error) => Effect.fail(new Error('port failed', { cause: error }))),
        )
      `,
    },
    {
      name: 'Should_Pass_When_MapErrorUsesTheCause',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.mapError((error) => new Error('port failed', { cause: error })),
        )
      `,
    },
    {
      name: 'Should_Pass_When_TapErrorReportsTheError',
      code: `
        import { Cause, Effect, ErrorReporter } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.tapError((error) => ErrorReporter.report(Cause.fail(error))),
        )
      `,
    },
    {
      name: 'Should_Pass_When_OptionFollowsAReportedFailure',
      code: `
        import { Cause, Effect, ErrorReporter } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.tapError((error) => ErrorReporter.report(Cause.fail(error))),
          Effect.option,
        )
      `,
    },
    {
      name: 'Should_Pass_When_OptionWrapsAReportedFailure',
      code: `
        import { Cause, Effect, ErrorReporter } from 'effect'
        const program = Effect.option(
          Effect.tapError(Effect.fail('bad'), (error) => ErrorReporter.report(Cause.fail(error))),
        )
      `,
    },
    {
      name: 'Should_Pass_When_BestEffortHandlesAcceptableLoss',
      code: `
        import { Failure } from '@systemfsoftware/effect-machine'
        const program = Failure.bestEffort('refresh the cache')(Effect.fail('cache unavailable'))
      `,
    },
    {
      name: 'Should_Pass_When_ANonEffectPromiseCatchesAFailure',
      code: `
        const load = () => Promise.resolve(1)
        const answer = load().catch(() => 0)
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsATest',
      filename: '/repo/apps/example/src/example.test.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAFixture',
      filename: '/repo/apps/example/fixtures/sample.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAStory',
      filename: '/repo/apps/example/src/sample.stories.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_CatchCauseHasNoParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catchCause(() => Effect.succeed(0)),
        )
      `,
      errors: [error('Effect.catchCause callback has no parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchDefectHasNoParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.die('bad').pipe(
          Effect.catchDefect(() => Effect.succeed(0)),
        )
      `,
      errors: [error('Effect.catchDefect callback has no parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchHasNoParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catch(() => Effect.succeed(0)),
        )
      `,
      errors: [error('Effect.catch callback has no parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_MapErrorHasNoParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.mapError(() => new Error('port failed')),
        )
      `,
      errors: [error('Effect.mapError callback has no parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_TapErrorNeverUsesItsParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.tapError((error) => Effect.void),
        )
      `,
      errors: [error('Effect.tapError callback never uses its parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchNeverUsesItsParameter',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catch((error) => Effect.succeed(0)),
        )
      `,
      errors: [error('Effect.catch callback never uses its parameter', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchAnswersWithAConstant',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catch((error) => {
            const detail = error
            return Effect.succeed(0)
          }),
        )
      `,
      errors: [error('Effect.catch callback answers with a constant', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchAnswersWithVoid',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catchCause((cause) => {
            void cause
            return Effect.void
          }),
        )
      `,
      errors: [error('Effect.catchCause callback answers with a constant', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_CatchAnswersWithVoidAfterAnUnusedConstant',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(
          Effect.catchCause((cause) => {
            const unused = cause
            return Effect.void
          }),
        )
      `,
      errors: [error('Effect.catchCause callback answers with a constant', CALLBACK_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingEffectIgnore',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
      errors: [error('Effect.ignore', IGNORE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingEffectIgnoreCause',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignoreCause(Effect.fail('bad'))
      `,
      errors: [error('Effect.ignoreCause', IGNORE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_PipingEffectIgnore',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(Effect.ignore)
      `,
      errors: [error('Effect.ignore', IGNORE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingOrElseSucceed',
      code: `
        import { Effect } from 'effect'
        const program = Effect.orElseSucceed(Effect.fail('bad'), 0)
      `,
      errors: [error('Effect.orElseSucceed', OR_ELSE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_PipingOrElseSucceed',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(Effect.orElseSucceed(0))
      `,
      errors: [error('Effect.orElseSucceed', OR_ELSE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingOptionWithoutReporting',
      code: `
        import { Effect } from 'effect'
        const program = Effect.option(Effect.fail('bad'))
      `,
      errors: [error('Effect.option', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_PipingOptionWithoutReporting',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(Effect.option)
      `,
      errors: [error('Effect.option', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_AScriptLosesTheCause',
      filename: '/repo/scripts/build.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
      errors: [error('Effect.ignore', IGNORE_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_AConfigLosesTheCause',
      filename: '/repo/vite.config.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.ignore(Effect.fail('bad'))
      `,
      errors: [error('Effect.ignore', IGNORE_TYPED_CALL)],
    },
  ],
})
