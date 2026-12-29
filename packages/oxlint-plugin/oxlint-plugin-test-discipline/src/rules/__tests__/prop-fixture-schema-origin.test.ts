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
      errors: [declaredSchemaError, declaredSchemaError, declaredSchemaError],
    },
    {
      name: 'Should_Report_When_ATestFileDeclaresASchema',
      code: `import { Schema as S } from 'effect'
const Order = S.Struct({ id: S.String })`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [declaredSchemaError],
    },
    {
      name: 'Should_Report_When_ATestFileDerivesASchema',
      code: `import { Schema as S } from 'effect'
const Bounded = S.Int.pipe(S.filter(() => true))`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [declaredSchemaError],
    },
    {
      name: 'Should_Report_When_ATestImportsASchemaFromATestFixturePath',
      code: `import { OrderSchema } from './__fixtures__/order.schema.js'`,
      filename: 'src/order/__tests__/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_AnApplicationTestImportsASchemaFromItsFixtures',
      code: `import { OrderSchema } from './__fixtures__/order.schema.js'`,
      filename: 'apps/shop/tests/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_AnApplicationTestImportsASchemaNamedBindingFromATestPath',
      code: `import { OrderSchema } from './fixtures.js'`,
      filename: 'apps/shop/tests/order.test.ts',
      errors: [testPathSchemaError],
    },
    {
      name: 'Should_Report_When_AnInSourceTestImportsASchemaFromATestPath',
      code: `${GUARD}
const { OrderSchema } = await import('./__fixtures__/order.schema.js')
${GUARD_END}`,
      filename: FILENAME,
      errors: [testPathSchemaError],
    },
  ],
})
