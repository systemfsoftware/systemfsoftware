import { noThrowInProperty } from '../no-throw-in-property.js'
import { createRuleTester } from './_tester.js'

const PROPERTY = 'src/__tests__/settle.workflow.property.test.ts'
const EXAMPLE = 'src/__tests__/settle.test.ts'
const IN_SOURCE = 'src/settle.ts'

createRuleTester().run('no-throw-in-property', noThrowInProperty, {
  valid: [
    {
      name: 'Should_Allow_ResultMatch_When_InsideAPredicate',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Result.match(decide(v), { onFailure: () => false, onSuccess: (y) => y === v }))`,
      filename: PROPERTY,
    },
    {
      name: 'Should_Allow_GetOrThrow_When_TheFixtureIsBuiltAsTheFileLoads',
      code: `const terms = Result.getOrThrow(S.decodeResult(Terms)({ id: 1 }))`,
      filename: PROPERTY,
    },
    {
      name: 'Should_Allow_GetOrThrow_When_TheTestIsNotAProperty',
      code: `it('reads', () => { Result.getOrThrow(read()) })`,
      filename: EXAMPLE,
    },
    {
      name: 'Should_Allow_GetOrElse_When_InsideAPredicate',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Option.getOrElse(decide(v), () => false))`,
      filename: PROPERTY,
    },
    {
      name: 'Should_Allow_GetOrThrow_When_ACallbackBuildsTheFixtureAsTheFileLoads',
      code: `const terms = raws.map((raw) => Result.getOrThrow(decodeTerms(raw)))`,
      filename: PROPERTY,
    },
    {
      name: 'Should_Allow_GetOrThrow_When_AnImmediatelyCalledFunctionBuildsTheFixture',
      code: `const terms = (() => Result.getOrThrow(decodeTerms(raw)))()`,
      filename: PROPERTY,
    },
    {
      name: 'Should_Allow_Import_When_TheNameIsOnlyImported',
      code: `import { getOrThrow } from 'effect/Result'`,
      filename: PROPERTY,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_ResultGetOrThrow_When_InsideAPredicate',
      code: `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Result.getOrThrow(decide(v)) === v)`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_AHelperOfThePropertyFileCallsIt',
      code: `const waits = (decided) => isWaits(Result.getOrThrow(decided))`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_AHelperDeclarationCallsIt',
      code: `function waits(decided) { return Option.getOrThrow(decided) }`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_PassedAsAValue',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => pipe(decide(v), Result.getOrThrow, isDone))`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrowWith_When_InsideAnEffectProperty',
      code:
        `it.effect.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Effect.succeed(Result.getOrThrowWith(decide(v), String)))`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_ImportedByName',
      code: `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => getOrThrow(decide(v)) === v)`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_ReadByAQuotedKey',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Result['getOrThrow'](decide(v)) === v)`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_ThePropertyIsInSource',
      code: `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => Result.getOrThrow(decide(v)) === v)`,
      filename: IN_SOURCE,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_Throw_When_InsideAPredicate',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => { if (!decide(v)) throw new Error('no'); return true })`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwStatement' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_AnImportedNameIsPassedAsAValue',
      code: `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide }, (decide, [v]) => pipe(decide(v), getOrThrow, isDone))`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_ACallbackInsideAHelperCallsIt',
      code: `const all = (xs) => xs.every((x) => Result.getOrThrow(decide(x)))`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
    {
      name: 'Should_Report_GetOrThrow_When_ACoverClassCallsIt',
      code:
        `it.prop('∀x_X_≡Y', { of: [A], subject: x.decide, cover: { done: [(v) => Result.getOrThrow(read(v)), 0.1] } }, () => true)`,
      filename: PROPERTY,
      errors: [{ messageId: 'throwingUnwrap' }],
    },
  ],
})
