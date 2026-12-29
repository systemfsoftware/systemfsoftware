import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { ERROR_LINE_QUESTION } from '../error-propagation.config.js'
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

const OPTION_TYPED_CALL =
  'let the typed error travel: use Effect.fromOption(option) or Option.match(option, { onSome, onNone })'
const RESULT_TYPED_CALL =
  'let the typed error travel: use Effect.fromResult(result) or Result.match(result, { onSuccess, onFailure })'
const UNDEFINED_TYPED_CALL =
  'let the typed error travel: use Option.fromNullishOr(value) and handle both cases with Option.match'
const DECODE_SYNC_TYPED_CALL = 'let SchemaError travel: use Schema.decodeEffect(<Schema>)(input)'
const DECODE_UNKNOWN_SYNC_TYPED_CALL = 'let SchemaError travel: use Schema.decodeUnknownEffect(<Schema>)(input)'
const ENCODE_SYNC_TYPED_CALL =
  'let SchemaError travel: use Formatter.formatJson(value) for JSON text, or Schema.encodeEffect(<Schema>)(value) for a schema with a refinement or transform'
const ENCODE_UNKNOWN_SYNC_TYPED_CALL =
  'let SchemaError travel: use Formatter.formatJson(value) for JSON text, or Schema.encodeUnknownEffect(<Schema>)(value) for a schema with a refinement or transform'
const LITERAL_CALL = '<Schema>.make({ ... })'

const error = (found: string, typedCall: string) => ({
  messageId: 'forcedAnswer',
  data: { found, question: ERROR_LINE_QUESTION, typedCall, literalCall: LITERAL_CALL },
})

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
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingOptionGetOrThrowWith',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrowWith(Option.some(1), () => 'missing')
      `,
      errors: [error('Option.getOrThrowWith', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingAnAliasedGetOrThrow',
      code: `
        import { Option as O } from 'effect'
        const answer = O.getOrThrow(O.some(1))
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingANamespaceGetOrThrow',
      code: `
        import * as O from 'effect/Option'
        const answer = O.getOrThrow(O.some(1))
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingADestructuredGetOrThrow',
      code: `
        import * as Option from 'effect/Option'
        const { getOrThrow } = Option
        const answer = getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_ADestructuredGetOrThrowIsNeverUsed',
      code: `
        import * as Option from 'effect/Option'
        const { getOrThrow } = Option
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_PipingGetOrThrow',
      code: `
        import { Option } from 'effect'
        const answer = Option.some(1).pipe(Option.getOrThrow)
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingResultGetOrThrow',
      code: `
        import { Result } from 'effect'
        const answer = Result.getOrThrow(Result.succeed(1))
      `,
      errors: [error('Result.getOrThrow', RESULT_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingUndefinedOrGetOrThrow',
      code: `
        import { UndefinedOr } from 'effect'
        const answer = UndefinedOr.getOrThrow(UndefinedOr.fromNullish(1))
      `,
      errors: [error('UndefinedOr.getOrThrow', UNDEFINED_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingSchemaDecodeSync',
      code: schemaCode(DECODE_SYNC),
      errors: [error(schemaFound(DECODE_SYNC), DECODE_SYNC_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingSchemaDecodeUnknownSync',
      code: schemaCode(DECODE_UNKNOWN_SYNC),
      errors: [error(schemaFound(DECODE_UNKNOWN_SYNC), DECODE_UNKNOWN_SYNC_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingSchemaEncodeSync',
      code: schemaCode(ENCODE_SYNC),
      errors: [error(schemaFound(ENCODE_SYNC), ENCODE_SYNC_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_UsingSchemaEncodeUnknownSync',
      code: schemaCode(ENCODE_UNKNOWN_SYNC),
      errors: [error(schemaFound(ENCODE_UNKNOWN_SYNC), ENCODE_UNKNOWN_SYNC_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_AScriptForcesAnAnswer',
      filename: '/repo/scripts/build.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
    {
      name: 'Should_Report_When_AConfigForcesAnAnswer',
      filename: '/repo/vite.config.ts',
      code: `
        import { Option } from 'effect'
        const answer = Option.getOrThrow(Option.some(1))
      `,
      errors: [error('Option.getOrThrow', OPTION_TYPED_CALL)],
    },
  ],
})
