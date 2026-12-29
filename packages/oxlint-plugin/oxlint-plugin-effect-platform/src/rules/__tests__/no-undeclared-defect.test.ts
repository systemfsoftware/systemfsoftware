import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { ERROR_LINE_QUESTION } from '../error-propagation.config.js'
import { noUndeclaredDefect } from '../no-undeclared-defect.js'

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

const error = (found: string) => ({
  messageId: 'undeclaredDefect',
  data: { found, question: ERROR_LINE_QUESTION },
})

ruleTester.run('no-undeclared-defect', noUndeclaredDefect, {
  valid: [
    {
      name: 'Should_Pass_When_UsingFailureDie',
      code: `
        import { Failure } from '@systemfsoftware/effect-machine'
        class ImpossibleState extends Failure.Defect('ImpossibleState', {}) {}
        const program = Failure.die(ImpossibleState.make({ message: 'settled without an outcome' }))
      `,
    },
    {
      name: 'Should_Pass_When_ReturningATypedError',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('network unavailable')
      `,
    },
    {
      name: 'Should_Pass_When_AThrowingFunctionDoesNotReturnAnEffect',
      code: `
        const parse = (value: string) => {
          if (value.length === 0) throw new Error('empty')
          return value
        }
      `,
    },
    {
      name: 'Should_Pass_When_APlainGeneratorThrows',
      code: `
        function* values() {
          throw new Error('plain generator')
        }
      `,
    },
    {
      name: 'Should_Pass_When_AStronglyNamedLocalFunctionIsNotFromEffect',
      code: `
        const orDie = (value: number) => value
        orDie(1)
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsATest',
      filename: '/repo/apps/example/src/example.test.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.orDie(Effect.succeed(1))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAFixture',
      filename: '/repo/apps/example/fixtures/sample.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.orDie(Effect.succeed(1))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAStory',
      filename: '/repo/apps/example/src/sample.stories.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.orDie(Effect.succeed(1))
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_UsingEffectDie',
      code: `
        import { Effect } from 'effect'
        const program = Effect.die('broken')
      `,
      errors: [error('Effect.die')],
    },
    {
      name: 'Should_Report_When_UsingEffectOrDie',
      code: `
        import { Effect } from 'effect'
        const program = Effect.orDie(Effect.fail('bad'))
      `,
      errors: [error('Effect.orDie')],
    },
    {
      name: 'Should_Report_When_UsingAnAliasedOrDie',
      code: `
        import { Effect as E } from 'effect'
        const program = E.orDie(Effect.fail('bad'))
      `,
      errors: [error('Effect.orDie')],
    },
    {
      name: 'Should_Report_When_UsingANamespaceOrDie',
      code: `
        import * as E from 'effect/Effect'
        const program = E.die('broken')
      `,
      errors: [error('Effect.die')],
    },
    {
      name: 'Should_Report_When_UsingADestructuredDie',
      code: `
        import * as Effect from 'effect/Effect'
        const { die } = Effect
        const program = die('broken')
      `,
      errors: [error('Effect.die')],
    },
    {
      name: 'Should_Report_When_ADestructuredDieIsNeverUsed',
      code: `
        import * as Effect from 'effect/Effect'
        const { die } = Effect
      `,
      errors: [error('Effect.die')],
    },
    {
      name: 'Should_Report_When_PipingOrDie',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fail('bad').pipe(Effect.orDie)
      `,
      errors: [error('Effect.orDie')],
    },
    {
      name: 'Should_Report_When_UsingPipeWithOrDie',
      code: `
        import { Effect, pipe } from 'effect'
        const program = pipe(Effect.fail('bad'), Effect.orDie)
      `,
      errors: [error('Effect.orDie')],
    },
    {
      name: 'Should_Report_When_UsingStreamDie',
      code: `
        import { Stream } from 'effect'
        const stream = Stream.die('broken')
      `,
      errors: [error('Stream.die')],
    },
    {
      name: 'Should_Report_When_UsingStreamOrDie',
      code: `
        import { Stream } from 'effect'
        const stream = Stream.orDie(Stream.fail('bad'))
      `,
      errors: [error('Stream.orDie')],
    },
    {
      name: 'Should_Report_When_UsingLayerOrDie',
      code: `
        import { Layer } from 'effect'
        const layer = Layer.orDie(Layer.fail('bad'))
      `,
      errors: [error('Layer.orDie')],
    },
    {
      name: 'Should_Report_When_UsingCauseDie',
      code: `
        import { Cause } from 'effect'
        const cause = Cause.die('broken')
      `,
      errors: [error('Cause.die')],
    },
    {
      name: 'Should_Report_When_UsingChannelDie',
      code: `
        import { Channel } from 'effect'
        const channel = Channel.die('broken')
      `,
      errors: [error('Channel.die')],
    },
    {
      name: 'Should_Report_When_UsingChannelOrDie',
      code: `
        import { Channel } from 'effect'
        const channel = Channel.orDie(Channel.fail('bad'))
      `,
      errors: [error('Channel.orDie')],
    },
    {
      name: 'Should_Report_When_UsingSinkDie',
      code: `
        import { Sink } from 'effect'
        const sink = Sink.die('broken')
      `,
      errors: [error('Sink.die')],
    },
    {
      name: 'Should_Report_When_UsingDeferredDie',
      code: `
        import { Deferred } from 'effect'
        const program = Deferred.die(Deferred.unsafeMake(), 'broken')
      `,
      errors: [error('Deferred.die')],
    },
    {
      name: 'Should_Report_When_UsingExitDie',
      code: `
        import { Exit } from 'effect'
        const exit = Exit.die('broken')
      `,
      errors: [error('Exit.die')],
    },
    {
      name: 'Should_Report_When_ThrowingInAGeneratorEffectFunction',
      code: `
        import { Effect } from 'effect'
        const program = Effect.gen(function* () {
          throw new Error('broken invariant')
        })
      `,
      errors: [error('throw')],
    },
    {
      name: 'Should_Report_When_ThrowingInAnEffectFnGenerator',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fn('program')(function* () {
          throw new Error('broken invariant')
        })
      `,
      errors: [error('throw')],
    },
    {
      name: 'Should_Report_When_ThrowingInAnEffectFnUntracedGenerator',
      code: `
        import { Effect } from 'effect'
        const program = Effect.fnUntraced(function* () {
          throw new Error('broken invariant')
        })
      `,
      errors: [error('throw')],
    },
    {
      name: 'Should_Report_When_ThrowingInAFunctionThatReturnsAnEffect',
      code: `
        import { Effect } from 'effect'
        const program = (): Effect.Effect<number> => {
          throw new Error('broken invariant')
        }
      `,
      errors: [error('throw')],
    },
    {
      name: 'Should_Report_When_ThrowingInAnEffectCallback',
      code: `
        import { Effect } from 'effect'
        const program = Effect.sync(() => {
          throw new Error('broken invariant')
        })
      `,
      errors: [error('throw')],
    },
    {
      name: 'Should_Report_When_AWrapperCallsOrDie',
      code: `
        import { Effect } from 'effect'
        const lift = (effect: Effect.Effect<number>) => Effect.orDie(effect)
      `,
      errors: [error('Effect.orDie')],
    },
    {
      name: 'Should_Report_When_AScriptCallsDie',
      filename: '/repo/scripts/build.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.die('broken')
      `,
      errors: [error('Effect.die')],
    },
    {
      name: 'Should_Report_When_AConfigCallsDie',
      filename: '/repo/vite.config.ts',
      code: `
        import { Effect } from 'effect'
        const program = Effect.die('broken')
      `,
      errors: [error('Effect.die')],
    },
  ],
})
