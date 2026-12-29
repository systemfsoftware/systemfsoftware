import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import {
  ACTUAL,
  EXPECTED,
  FIX,
  TEST_DECLARED_SCHEMA_ACTUAL,
  TEST_DECLARED_SCHEMA_EXPECTED,
  TEST_DECLARED_SCHEMA_FIX,
  TEST_DECLARED_SCHEMA_NAME,
  TEST_PATH_SCHEMA_ACTUAL,
  TEST_PATH_SCHEMA_EXPECTED,
  TEST_PATH_SCHEMA_FIX,
  TEST_PATH_SCHEMA_NAME,
  VIOLATION_NAME,
} from '../prop-fixture-schema-origin.config.js'
import { propFixtureSchemaOrigin } from '../prop-fixture-schema-origin.js'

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

const FILENAME = 'src/DaemonPolicy.schema.ts'
const TEST_FILENAME = 'src/DaemonPolicy.test.ts'

const EXPECTED_DATA = { name: VIOLATION_NAME, expected: EXPECTED, actual: ACTUAL, fix: FIX }
const DECLARED_SCHEMA_DATA = {
  name: TEST_DECLARED_SCHEMA_NAME,
  expected: TEST_DECLARED_SCHEMA_EXPECTED,
  actual: TEST_DECLARED_SCHEMA_ACTUAL,
  fix: TEST_DECLARED_SCHEMA_FIX,
}
const TEST_PATH_SCHEMA_DATA = {
  name: TEST_PATH_SCHEMA_NAME,
  expected: TEST_PATH_SCHEMA_EXPECTED,
  actual: TEST_PATH_SCHEMA_ACTUAL,
  fix: TEST_PATH_SCHEMA_FIX,
}
const declaredSchemaError = { messageId: 'testDeclaredSchema' as const, data: DECLARED_SCHEMA_DATA }
const testPathSchemaError = { messageId: 'testPathSchemaImport' as const, data: TEST_PATH_SCHEMA_DATA }

const GUARD = 'if (import.meta.vitest !== void 0) {'
const GUARD_BARE = 'if (import.meta.vitest) {'
const GUARD_END = '}'

const IMPORTS = `import { Schema as S } from 'effect'
const Lit = S.TaggedStruct('Lit', { value: S.Finite })`

const BAD_INLINE_UNION = `const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
const Chain = S.Union([Lit, Cons])`

const ORDINARY_CALLS = [
  `import { Schema as S } from 'effect'`,
  `import { Order } from '../order.js'`,
  `const raw = {}`,
  'const decoded = S.decodeUnknown' + 'Sync(Order)(raw)',
  `const same = S.toEquivalence(Order)`,
  `const isOrder = S.is(Order)`,
  `it.prop('law', { of: [Order] }, (s, [v]) => v !== null)`,
].join('\n')

ruleTester.run('prop-fixture-schema-origin', propFixtureSchemaOrigin, {
  valid: [
    {
      name: 'Should_StaySilent_When_TheRecursiveUnionEntersThroughANamedBuilder',
      code: `${IMPORTS}
const defineExpr = (build) => build()
${GUARD}
const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
const Chain = defineExpr(() => S.Union([Lit, Cons]))
${GUARD_END}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheRecursiveUnionEntersThroughAnImportedHelper',
      code: `import { buildChain } from './chain.builder.js'
import { Schema as S } from 'effect'
const Lit = S.TaggedStruct('Lit', { value: S.Finite })
${GUARD_BARE}
const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
const Chain = buildChain({ base: [Lit], recur: [Cons] })
${GUARD_END}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheRecursiveUnionDeclaresItsGenerationIntent',
      code: `${IMPORTS}
${GUARD}
const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
const Chain = S.Union([Lit, Cons]).annotate({
  identifier: 'Chain',
  recursionBudget: { maxDepth: 3, depthSize: 'small' },
})
${GUARD_END}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheRecursiveUnionDeclaresItsDerivation',
      code: `${IMPORTS}
${GUARD}
const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
const Chain = S.Union([Lit, Cons]).annotate({ identifier: 'Chain', toCodecArbitrary: () => Schema.link() })

${GUARD_END}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheInlineUnionIsNotRecursive',
      code: `${IMPORTS}
${GUARD}
const Flat = S.Union([S.String, S.Int])
${GUARD_END}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheInlineRecursiveUnionIsOutsideTestScope',
      code: `${IMPORTS}
${BAD_INLINE_UNION}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_TheGuardIsNotAnInSourceGuard',
      code: `${IMPORTS}
if (someCondition) {
${BAD_INLINE_UNION}
}`,
      filename: FILENAME,
    },
    {
      name: 'Should_StaySilent_When_ATestImportsASchemaFromPackageSource',
      code: `import { OrderSchema } from '../order.schema.js'
export const use = OrderSchema`,
      filename: 'src/order/__tests__/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_ATestTypeImportsASchemaFromATestPath',
      code: `import type { OrderSchema } from './__fixtures__/order.schema.js'
export type Order = typeof OrderSchema`,
      filename: 'src/order/__tests__/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_AnApplicationTestImportsASchemaFromSource',
      code: `import { OrderSchema } from '../src/order.schema.js'`,
      filename: 'apps/shop/tests/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_OrdinarySchemaCallsAreNotPropertyDraws',
      code: ORDINARY_CALLS,
      filename: 'src/order/__tests__/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_APropertyDrawsASchemaStraightFromAPackage',
      code: `import { Schema as S } from 'effect'
it.prop('law', { of: [S.Int] }, (s, [v]) => v === v)`,
      filename: 'src/order/__tests__/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_APropertyDrawsASchemaImportedFromPackageSource',
      code: `import { Order } from '../order.js'
it.prop('law', { of: [Order] }, (s, [v]) => v !== null)`,
      filename: 'src/order/__tests__/order.test.ts',
    },
    {
      name: 'Should_StaySilent_When_APropertyHasAWorkflowSubject',
      code: `import { Schema as S } from 'effect'
import { settle } from './settle.workflow.js'
it.prop('law', { of: [S.Struct({ id: S.String })], subject: settle.decide }, (s, [v]) => true)`,
      filename: 'src/settle.workflow.property.test.ts',
    },
    {
      name: 'Should_StaySilent_When_ASourceImportLivesInACheckoutUnderTests',
      cwd: '/home/me/tests/repo',
      code: `import { Order } from '../order.js'
it.prop('law', { of: [Order] }, (s, [v]) => v !== null)`,
      filename: '/home/me/tests/repo/packages/lib/src/order/__tests__/order.test.ts',
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_TheInlineRecursiveUnionIsInsideTheGuard',
      code: `${IMPORTS}
${GUARD}
${BAD_INLINE_UNION}
${GUARD_END}`,
      filename: FILENAME,
      errors: [{ messageId: 'handRolledRecursiveFixture', data: EXPECTED_DATA }],
    },
    {
      name: 'Should_Report_When_TheInlineRecursiveUnionIsBuiltInsideAnIife',
      code: `${IMPORTS}
${GUARD}
const Chain = (() => {
  const Cons = S.suspend(() => S.Struct({ _tag: S.Literal('Cons'), tail: Chain }))
  return S.Union([Lit, Cons])
})()
${GUARD_END}`,
      filename: FILENAME,
      errors: [{ messageId: 'handRolledRecursiveFixture', data: EXPECTED_DATA }],
    },
    {
      name: 'Should_Report_When_TheInlineRecursiveUnionIsInATestFile',
      code: `${IMPORTS}
${BAD_INLINE_UNION}`,
      filename: TEST_FILENAME,
      errors: [{ messageId: 'handRolledRecursiveFixture', data: EXPECTED_DATA }],
    },
    {
      name: 'Should_Report_When_APropertyDrawsAnInlineSchema',
      code: `import { Schema as S } from 'effect'
it.prop('law', { of: [S.Struct({ id: S.String })] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [declaredSchemaError],
    },
    {
      name: 'Should_Report_When_APropertyDrawsALocalConst',
      code: `import { Schema as S } from 'effect'
const Local = S.Struct({ id: S.String })
it.prop('law', { of: [Local] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [declaredSchemaError],
    },
    {
      name: 'Should_Report_When_APropertyDrawsALocalClass',
      code: `import { Schema as S } from 'effect'
class Draw extends S.Class('Draw')({ id: S.String }) {}
it.prop('law', { of: [Draw] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [declaredSchemaError],
    },
    {
      name: 'Should_Report_When_APropertyDrawsASchemalessFixtureName',
      code: `import { order } from './__fixtures__/order.js'
it.prop('law', { of: [order] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_APropertyDrawsANamespaceFromAFixture',
      code: `import * as Drawn from './__fixtures__/draws.js'
it.prop('law', { of: [Drawn.order] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_APropertyDrawsFromATestFolderOutsideSrc',
      code: `import { order } from '../../../test/order.js'
it.prop('law', { of: [order] }, (s, [v]) => true)`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_ATestFolderImportLivesInACheckoutUnderSrc',
      cwd: '/home/me/src/repo',
      code: `import { order } from '../test/order.js'
it.prop('law', { of: [order] }, (s, [v]) => true)`,
      filename: '/home/me/src/repo/packages/lib/__tests__/order.test.ts',
      errors: [testPathSchemaError],
    },
  ],
})
