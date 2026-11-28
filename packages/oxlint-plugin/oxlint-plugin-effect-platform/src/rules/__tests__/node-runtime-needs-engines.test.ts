import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { nodeRuntimeNeedsEngines } from '../node-runtime-needs-engines.js'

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

const FIXTURES = `${import.meta.dirname}/../__fixtures__`
const UNDECLARED = `${FIXTURES}/undeclared/src/feature.ts`
const UNDECLARED_LIB = `${FIXTURES}/undeclared/lib/base.js`
const UNDECLARED_TEST = `${FIXTURES}/undeclared/src/feature.test.ts`
const UNDECLARED_TESTS_DIR = `${FIXTURES}/undeclared/tests/helper.ts`
const DECLARED = `${FIXTURES}/declared/src/feature.ts`
const DECLARED_LIB = `${FIXTURES}/declared/lib/base.js`
const MALFORMED = `${FIXTURES}/malformed/src/feature.ts`
const EMPTY_ENGINES = `${FIXTURES}/empty-engines/src/feature.ts`
const PRIVATE_TEST = `${FIXTURES}/private/tests/feature.test.ts`

const undeclared = { messageId: 'nodeRuntimeNeedsEngines' }
const malformed = { messageId: 'malformedEngines' }

ruleTester.run('node-runtime-needs-engines', nodeRuntimeNeedsEngines, {
  valid: [
    {
      name: 'Should_Pass_When_TheStringLiteralNamesANodeGlobal',
      code: "const api = 'process.hrtime'",
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_ALocalBindingShadowsProcess',
      code: "const process = { cwd: () => '.' }\nprocess.cwd()",
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_AProcessParameterCrossesTheBoundary',
      code: 'const cwd = (process: { cwd: () => string }) => process.cwd()',
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_ANonNodePropertyIsReadOffTheGlobalThis',
      code: 'const fromGlobalThis = globalThis.fetch',
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_ANonNodeKeyIsReadThroughReflect',
      code: "const descriptor = Reflect.get(globalThis, 'fetch')",
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_ANonNodeNameIsDestructuredOffTheGlobalThis',
      code: 'const { fetch } = globalThis',
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_TheMemberPropertyIsNamedLikeANodeGlobal',
      code: 'const holder = { process: 1 }\nconst value = holder.process',
      filename: UNDECLARED,
    },
    {
      name: 'Should_Pass_When_ANodeGlobalIsUsedInATestFileOfAShippingPackage',
      code: 'process.cwd()',
      filename: UNDECLARED_TEST,
    },
    {
      name: 'Should_Pass_When_ANodeGlobalIsUsedInATestsDirectoryOfAShippingPackage',
      code: 'process.cwd()',
      filename: UNDECLARED_TESTS_DIR,
    },
    {
      name: 'Should_Pass_When_ThePackageDeclaresEnginesAndReadsTheProcess',
      code: 'process.cwd()',
      filename: DECLARED,
    },
    {
      name: 'Should_Pass_When_ThePackageDeclaresEnginesAndReadsTheProcessReflectively',
      code: "Reflect.get(globalThis, 'process')",
      filename: DECLARED,
    },
    {
      name: 'Should_Pass_When_ThePackageDeclaresEnginesAndImportsANodeBuiltin',
      code: "import { readFileSync } from 'node:fs'",
      filename: DECLARED,
    },
    {
      name: 'Should_Pass_When_ShippedLibCodeInADeclaringPackageReadsTheProcess',
      code: 'process.cwd()',
      filename: DECLARED_LIB,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_TheProcessIsReadReflectivelyOffAConfiguredGlobalThis',
      code: "const host = Reflect.get(globalThis, 'process')",
      filename: UNDECLARED,
      languageOptions: { globals: { globalThis: 'readonly', process: 'readonly' } },
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsAConfiguredGlobal',
      code: 'const cwd = process.cwd()',
      filename: UNDECLARED,
      languageOptions: { globals: { process: 'readonly' } },
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadReflectively',
      code: "const process = Reflect.get(globalThis, 'process')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadReflectivelyThroughATemplateKey',
      code: 'const process = Reflect.get(globalThis, `process`)',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadThroughTheGlobalThis',
      code: 'globalThis.process.exit(1)',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadThroughAComputedStringKey',
      code: "globalThis['process'].exit(1)",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadThroughTheGlobalObject',
      code: 'global.process.exit(1)',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_AComputedKeyIsReadOffTheGlobalObject',
      code: 'const read = (name: string) => global[name]',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_ReportTheUndeclaredForm_When_EnginesNodeIsEmpty',
      code: "import { readFileSync } from 'node:fs'",
      filename: EMPTY_ENGINES,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsDestructuredOffTheGlobalThis',
      code: 'const { process } = globalThis',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheProcessIsReadAsAFreeGlobal',
      code: 'process.cwd()',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_BufferIsReadAsAFreeGlobal',
      code: "Buffer.from('x')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_DirnameIsReadAsAFreeGlobal',
      code: 'const here = __dirname',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ClearImmediateIsCalledAsAFreeGlobal',
      code: 'clearImmediate(undefined)',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_TheModuleObjectIsRead',
      code: 'module.exports = {}',
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ARequireIsCalled',
      code: "const fs = require('fs')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ImportMetaResolveIsRead',
      code: "const here = import.meta.resolve('./feature.js')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_APropertyDescriptorIsReadOffTheGlobalThis',
      code: "Object.getOwnPropertyDescriptor(globalThis, 'process')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ANodeBuiltinIsImportedWithThePrefix',
      code: "import 'node:fs'",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ANodeBuiltinIsImportedWithoutThePrefix',
      code: "import path from 'path'",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ANodeBuiltinIsImportedDynamically',
      code: "const fs = await import('node:fs')",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ANodeBuiltinIsReexported',
      code: "export { readFileSync } from 'node:fs'",
      filename: UNDECLARED,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_ShippedLibCodeReadsTheProcess',
      code: 'process.cwd()',
      filename: UNDECLARED_LIB,
      errors: [undeclared],
    },
    {
      name: 'Should_Report_When_AnEnginesRangeIsOutsideTheAcceptedForm',
      code: 'process.cwd()',
      filename: MALFORMED,
      errors: [malformed],
    },
    {
      name: 'Should_Report_When_APrivatePackagesTestFileReadsTheProcess',
      code: 'process.cwd()',
      filename: PRIVATE_TEST,
      errors: [undeclared],
    },
  ],
})
