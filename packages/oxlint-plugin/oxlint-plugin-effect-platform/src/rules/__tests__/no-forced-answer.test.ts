import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { noForcedAnswer } from '../no-forced-answer.js'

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

const DECODE_SYNC = ['decode', 'Sync'].join('')
const ENCODE_SYNC = ['encode', 'Sync'].join('')
const DECODE_UNKNOWN_SYNC = ['decodeUnknown', 'Sync'].join('')
const ENCODE_UNKNOWN_SYNC = ['encodeUnknown', 'Sync'].join('')

const schemaCode = (name: string): string =>
  `import * as S from 'effect/Schema'\nconst User = S.Struct({ name: S.String })\nconst value = S.${name}(User)({ name: 'Ada' })`

const schemaFound = (name: string): string => `Schema.${name}`

const error = (found: string) => ({ messageId: 'forcedAnswer', data: { found } })

ruleTester.run('no-forced-answer', noForcedAnswer, {
  valid: [
    {
      name: 'Should_Pass_When_MatchingAnOption',
      code: `
        import { Option } from 'effect'
        const answer = Option.match(Option.some(1), {
          onNone: () => 0,
          onSome: (value) => value,
        })
      `,
    },
    {
      name: 'Should_Pass_When_UsingGetOrElse',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrElse(Option.some(1), () => 0)
      `,
    },
    {
      name: 'Should_Pass_When_UsingADecodeEffect',
      code: `
        import * as S from 'effect/Schema'
        const User = S.Struct({ name: S.String })
        const value = S.decodeUnknownEffect(User)({ name: 'Ada' })
      `,
    },
    {
      name: 'Should_Pass_When_UsingAnEncodeEffect',
      code: `
        import * as S from 'effect/Schema'
        const User = S.Struct({ name: S.String })
        const value = S.encodeEffect(User)({ name: 'Ada' })
      `,
    },
    {
      name: 'Should_Pass_When_BuildingAFixedLiteralWithMake',
      code: `
        import * as S from 'effect/Schema'
        class User extends S.TaggedError<User>()('User', { name: S.String }) {}
        const value = User.make({ name: 'Ada' })
      `,
    },
    {
      name: 'Should_Pass_When_AStronglyNamedLocalFunctionIsNotFromEffect',
      code: `
        const getOrThrow = (value: number) => value
        getOrThrow(1)
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsATest',
      filename: '/repo/apps/example/src/example.test.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAFixture',
      filename: '/repo/apps/example/fixtures/sample.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
    },
    {
      name: 'Should_Pass_When_AFileIsAStory',
      filename: '/repo/apps/example/src/sample.stories.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_UsingOptionGetOrThrow',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingOptionGetOrThrowWith',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrowWith(Option.some(1), () => 'missing')
      `,
      errors: [error('Option.getOrThrowWith')],
    },
    {
      name: 'Should_Report_When_UsingAnAliasedGetOrThrow',
      code: `
        import { Option as O } from 'effect'
        const answer = O.getOrThrow(O.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingANamespaceGetOrThrow',
      code: `
        import * as O from 'effect/Option'
        const answer = O.getOrThrow(O.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingADestructuredGetOrThrow',
      code: `
        import * as Option from 'effect/Option'
        const { getOrThrow } = Option
        const answer = getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_PipingGetOrThrow',
      code: `
        import { Option } from 'effect'
        const answer = Option.some(1).pipe(Option.getOrThrow)
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingResultGetOrThrow',
      code: `
        import { Result } from 'effect'
        const answer = Result.getOrThrow(Result.succeed(1))
      `,
      errors: [error('Result.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingExitGetOrThrow',
      code: `
        import { Exit } from 'effect'
        const answer = Exit.getOrThrow(Exit.succeed(1))
      `,
      errors: [error('Exit.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingUndefinedOrGetOrThrow',
      code: `
        import { UndefinedOr } from 'effect'
        const answer = UndefinedOr.getOrThrow(UndefinedOr.fromNullish(1))
      `,
      errors: [error('UndefinedOr.getOrThrow')],
    },
    {
      name: 'Should_Report_When_UsingSchemaDecodeSync',
      code: schemaCode(DECODE_SYNC),
      errors: [error(schemaFound(DECODE_SYNC))],
    },
    {
      name: 'Should_Report_When_UsingSchemaDecodeUnknownSync',
      code: schemaCode(DECODE_UNKNOWN_SYNC),
      errors: [error(schemaFound(DECODE_UNKNOWN_SYNC))],
    },
    {
      name: 'Should_Report_When_UsingSchemaEncodeSync',
      code: schemaCode(ENCODE_SYNC),
      errors: [error(schemaFound(ENCODE_SYNC))],
    },
    {
      name: 'Should_Report_When_UsingSchemaEncodeUnknownSync',
      code: schemaCode(ENCODE_UNKNOWN_SYNC),
      errors: [error(schemaFound(ENCODE_UNKNOWN_SYNC))],
    },
    {
      name: 'Should_Report_When_AScriptForcesAnAnswer',
      filename: '/repo/scripts/build.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
    {
      name: 'Should_Report_When_AConfigForcesAnAnswer',
      filename: '/repo/vite.config.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow')],
    },
  ],
})
