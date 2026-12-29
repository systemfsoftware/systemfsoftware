import {
  laneTestInSrcDetail,
  notAPropertyDetail,
  propertyTestLocationDetail,
  SCHEMA_TEST_DETAIL,
  testFileInSrcDetail,
} from '../no-test-file-in-src.config.js'
import { noTestFileInSrc } from '../no-test-file-in-src.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester()

const DEFAULT_DIR = '__tests__'

const unsanctioned = (name: string, dir: string = DEFAULT_DIR) => [{
  messageId: 'testFileInSrc',
  data: { name, ...testFileInSrcDetail(dir) },
}]

const laneTest = (name: string, dir: string = DEFAULT_DIR) => [{
  messageId: 'laneTestInSrc',
  data: { name, ...laneTestInSrcDetail(dir) },
}]

const schemaTest = (name: string) => [{
  messageId: 'schemaTestInSrc',
  data: { name, ...SCHEMA_TEST_DETAIL },
}]

const propertyLocation = (name: string, dir: string = DEFAULT_DIR) => [{
  messageId: 'propertyTestOutsideTestsDir',
  data: { name, ...propertyTestLocationDetail(dir) },
}]

const notAProperty = (name: string, dir: string = DEFAULT_DIR) => [{
  messageId: 'testFileInSrc',
  data: { name, ...notAPropertyDetail(dir) },
}]

const PROPERTY = `it.prop('p', { of: [arb], subject: (x) => x, runs: 100 }, (s, [v]) => v === v)`

const SCENARIO = `import { it } from '@systemfsoftware/vitest'\nit('x', () => {})`

const GHERKIN = `import { makeFeature } from '@systemfsoftware/effect-gherkin-spec'\n`
const DIFFERENTIAL = `import { Differential } from '@systemfsoftware/differential-spec'\n`
const TRACE = `import { Rel } from '@systemfsoftware/trace-spec'\n`
const CONFORMANCE = `import { Conformance } from '@systemfsoftware/conformance-spec'\n`
const FAST_CHECK = `import * as fc from 'fast-check'\n`

ruleTester.run('no-test-file-in-src', noTestFileInSrc, {
  valid: [
    {
      name: 'Should_Allow_PropertyTestInSrc_When_InsideNestedTestsDir',
      code: PROPERTY,
      filename: '/repo/pkg/src/__tests__/confirm-order.workflow.property.test.ts',
    },
    {
      name: 'Should_Allow_PropertyTestInSrc_When_InsideDeeperNestedTestsDir',
      code: PROPERTY,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.workflow.property.test.ts',
    },
    {
      name: 'Should_Allow_SchemaLawsEntryPoint_When_NamedExactly',
      code: '',
      filename: '/repo/pkg/src/schema-laws.test.ts',
    },
    {
      name: 'Should_Allow_NonTestFileInSrc_When_WorkflowSource',
      code: '',
      filename: '/repo/pkg/src/confirm-order.workflow.ts',
    },
    {
      name: 'Should_Allow_SchemaTestOutsideSrc_When_RuleInactive',
      code: '',
      filename: '/repo/pkg/tests/money.schema.test.ts',
    },
    {
      name: 'Should_Allow_IntegrationTestOutsideSrc_When_InTestsDir',
      code: '',
      filename: '/repo/pkg/tests/confirm-order.integration.test.ts',
    },
    {
      name: 'Should_Allow_IntegrationTestOutsideSrc_When_InDoubleUnderscoreTestsDir',
      code: '',
      filename: '/repo/pkg/__tests__/confirm-order.integration.test.ts',
    },
    {
      name: 'Should_StaySilent_When_TestIsInConfiguredDir',
      code: PROPERTY,
      filename: '/repo/pkg/src/order/spec/confirm-order.workflow.property.test.ts',
      options: [{ sanctionedDirs: ['spec'] }],
    },
    {
      name: 'Should_Allow_ASanctionedPropertyName_When_TheFileImportsFastCheck',
      code: `import * as fc from 'fast-check'\nexport const arb = fc.integer()`,
      filename: '/repo/pkg/src/__tests__/confirm-order.workflow.property.test.ts',
    },
    {
      name: 'Should_Allow_PlainUnitTest_When_InsideTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/a.test.ts',
    },
    {
      name: 'Should_Allow_PlainUnitTest_When_InsideTestsDirAsTsx',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/a.test.tsx',
    },
    {
      name: 'Should_Allow_PlainUnitTest_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.test.ts',
    },
    {
      name: 'Should_Allow_PlainUnitTest_When_InsideNestedTestsDirAsTsx',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.test.tsx',
    },
    {
      name: 'Should_Allow_WorkflowUnitTest_When_InsideTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.workflow.test.ts',
    },
    {
      name: 'Should_Allow_WorkflowUnitTest_When_InsideTestsDirAsTsx',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.workflow.test.tsx',
    },
    {
      name: 'Should_Allow_ColocatedUnitTest_When_InsideTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/backoff.kernel.test.ts',
    },
    {
      name: 'Should_Allow_CellUnitTest_When_InsideTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/price.cell.test.ts',
    },
    {
      name: 'Should_Allow_TypeOnlyGherkinImport_When_NameIsAPlainUnitTest',
      code: `import type { Feature } from '@systemfsoftware/effect-gherkin-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
    },
    {
      name: 'Should_Allow_TypeOnlyDifferentialImport_When_NameIsAPlainUnitTest',
      code: `import type { Differential } from '@systemfsoftware/differential-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
    },
    {
      name: 'Should_Allow_TypeOnlyTraceImport_When_NameIsAPlainUnitTest',
      code: `import type { Suite } from '@systemfsoftware/trace-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
    },
    {
      name: 'Should_Allow_TypeOnlyConformanceImport_When_NameIsAPlainUnitTest',
      code: `import type { Conformance } from '@systemfsoftware/conformance-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
    },
    {
      name: 'Should_Allow_NamedTypeOnlyConformanceImport_When_NameIsAPlainUnitTest',
      code: `import { type Conformance } from '@systemfsoftware/conformance-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/order/__tests__/x.test.ts',
    },
    {
      name: 'Should_Allow_InSourceUnitTest_When_TestingAPrivateFunction',
      code: `function helper(x: number): number { return x + 1 }
export const publicFn = (x: number): number => helper(x)
if (import.meta.vitest) {
  const { it, expect } = await import('@systemfsoftware/vitest')
  it('adds one', () => { expect(helper(1)).toBe(2) })
}`,
      filename: '/repo/pkg/src/order/confirm-order.ts',
    },
  ],
  invalid: [
    {
      name: 'Should_ReportAScenarioFile_When_ASanctionedPropertyNameHoldsOnlyPlainIt',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.workflow.property.test.ts',
      errors: notAProperty('x.workflow.property.test.ts'),
    },
    {
      name: 'Should_ReportAScenarioFile_When_ADifferentialFileTakesASanctionedPropertyName',
      code: `${DIFFERENTIAL}${FAST_CHECK}`,
      filename: '/repo/pkg/src/__tests__/x.workflow.property.test.ts',
      errors: laneTest('x.workflow.property.test.ts'),
    },
    {
      name: 'Should_ReportAScenarioFile_When_AGherkinFileTakesASanctionedPropertyName',
      code: `${GHERKIN}${FAST_CHECK}`,
      filename: '/repo/pkg/src/__tests__/x.workflow.property.test.ts',
      errors: laneTest('x.workflow.property.test.ts'),
    },
    {
      name: 'Should_Report_SchemaTestInSrc_When_LawsAreGenerated',
      code: '',
      filename: '/repo/pkg/src/money.schema.test.ts',
      errors: schemaTest('money.schema.test.ts'),
    },
    {
      name: 'Should_Report_NestedSchemaTestInSrc_When_InTestsDir',
      code: '',
      filename: '/repo/pkg/src/internal/__tests__/restart-decision.schema.test.ts',
      errors: schemaTest('restart-decision.schema.test.ts'),
    },
    {
      name: 'Should_Report_SchemaLawsSuffix_When_NotTheExactEntryPoint',
      code: '',
      filename: '/repo/pkg/src/money.schema-laws.test.ts',
      errors: unsanctioned('money.schema-laws.test.ts'),
    },
    {
      name: 'Should_Report_PlainTestInSrc_When_NotProperty',
      code: '',
      filename: '/repo/pkg/src/hook-timeout.test.ts',
      errors: unsanctioned('hook-timeout.test.ts'),
    },
    {
      name: 'Should_Report_ConformanceTestInSrc_When_LaneIsOutsideSrcOnly',
      code: '',
      filename: '/repo/pkg/src/linearizable.conformance.test.ts',
      errors: laneTest('linearizable.conformance.test.ts'),
    },
    {
      name: 'Should_Report_FooTestInSrc_When_Arbitrary',
      code: '',
      filename: '/repo/pkg/src/foo.test.ts',
      errors: unsanctioned('foo.test.ts'),
    },
    {
      name: 'Should_Report_SpecInSrc_When_NotProperty',
      code: '',
      filename: '/repo/pkg/src/foo.spec.ts',
      errors: unsanctioned('foo.spec.ts'),
    },
    {
      name: 'Should_Report_NestedTestInSrc_When_InsideDeeperDir',
      code: '',
      filename: '/repo/pkg/src/nested/a.test.ts',
      errors: unsanctioned('a.test.ts'),
    },
    {
      name: 'Should_Report_UnitTestInSanctionedDir_When_ItCarriesAnMtsExtension',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/confirm-order.workflow.test.mts',
      errors: unsanctioned('confirm-order.workflow.test.mts'),
    },
    {
      name: 'Should_Report_SpecTestInSanctionedDir_When_ItIsNotATestSuffix',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/confirm-order.spec.ts',
      errors: unsanctioned('confirm-order.spec.ts'),
    },
    {
      name: 'Should_Report_PropertyTestInSrc_When_BesideItsSource',
      code: '',
      filename: '/repo/pkg/src/confirm-order.workflow.property.test.ts',
      errors: propertyLocation('confirm-order.workflow.property.test.ts'),
    },
    {
      name: 'Should_Report_PropertyTestInSrc_When_BesideSourceInDeeperDir',
      code: '',
      filename: '/repo/pkg/src/order/confirm-order.workflow.property.test.ts',
      errors: propertyLocation('confirm-order.workflow.property.test.ts'),
    },
    {
      name: 'Should_Report_When_WorkflowPropertyTestStemCarriesExtraPeriod',
      code: '',
      filename: '/repo/pkg/src/order/__tests__/a.b.workflow.property.test.ts',
      errors: propertyLocation('a.b.workflow.property.test.ts'),
    },
    {
      name: 'Should_Report_When_ConfiguredDirReplacesTheDefault',
      code: '',
      filename: '/repo/pkg/src/order/__tests__/place-order.workflow.property.test.ts',
      options: [{ sanctionedDirs: ['spec'] }],
      errors: propertyLocation('place-order.workflow.property.test.ts', 'spec'),
    },
    {
      name: 'Should_Report_When_DirIsAPrefixOfASanctionedDir',
      code: '',
      filename: '/repo/pkg/src/order/__test__/place-order.workflow.property.test.ts',
      errors: propertyLocation('place-order.workflow.property.test.ts'),
    },
    {
      name: 'Should_Refuse_IntegrationNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.integration.test.ts',
      errors: laneTest('x.integration.test.ts'),
    },
    {
      name: 'Should_Refuse_IntegrationNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.integration.test.tsx',
      errors: laneTest('x.integration.test.tsx'),
    },
    {
      name: 'Should_Refuse_IntegrationNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.integration.test.ts',
      errors: laneTest('x.integration.test.ts'),
    },
    {
      name: 'Should_Refuse_IntegrationNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.integration.test.tsx',
      errors: laneTest('x.integration.test.tsx'),
    },
    {
      name: 'Should_Refuse_DifferentialNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.differential.test.ts',
      errors: laneTest('x.differential.test.ts'),
    },
    {
      name: 'Should_Refuse_DifferentialNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.differential.test.tsx',
      errors: laneTest('x.differential.test.tsx'),
    },
    {
      name: 'Should_Refuse_DifferentialNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.differential.test.ts',
      errors: laneTest('x.differential.test.ts'),
    },
    {
      name: 'Should_Refuse_DifferentialNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.differential.test.tsx',
      errors: laneTest('x.differential.test.tsx'),
    },
    {
      name: 'Should_Refuse_TraceNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.trace.test.ts',
      errors: laneTest('x.trace.test.ts'),
    },
    {
      name: 'Should_Refuse_TraceNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.trace.test.tsx',
      errors: laneTest('x.trace.test.tsx'),
    },
    {
      name: 'Should_Refuse_TraceNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.trace.test.ts',
      errors: laneTest('x.trace.test.ts'),
    },
    {
      name: 'Should_Refuse_TraceNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.trace.test.tsx',
      errors: laneTest('x.trace.test.tsx'),
    },
    {
      name: 'Should_Refuse_ConformanceNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.conformance.test.ts',
      errors: laneTest('x.conformance.test.ts'),
    },
    {
      name: 'Should_Refuse_ConformanceNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.conformance.test.tsx',
      errors: laneTest('x.conformance.test.tsx'),
    },
    {
      name: 'Should_Refuse_ConformanceNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.conformance.test.ts',
      errors: laneTest('x.conformance.test.ts'),
    },
    {
      name: 'Should_Refuse_ConformanceNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.conformance.test.tsx',
      errors: laneTest('x.conformance.test.tsx'),
    },
    {
      name: 'Should_Refuse_RunnerNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.runner.test.ts',
      errors: laneTest('x.runner.test.ts'),
    },
    {
      name: 'Should_Refuse_RunnerNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.runner.test.tsx',
      errors: laneTest('x.runner.test.tsx'),
    },
    {
      name: 'Should_Refuse_RunnerNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.runner.test.ts',
      errors: laneTest('x.runner.test.ts'),
    },
    {
      name: 'Should_Refuse_RunnerNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.runner.test.tsx',
      errors: laneTest('x.runner.test.tsx'),
    },
    {
      name: 'Should_Refuse_E2eNameTs_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.e2e.test.ts',
      errors: laneTest('x.e2e.test.ts'),
    },
    {
      name: 'Should_Refuse_E2eNameTsx_When_InsideNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/__tests__/x.e2e.test.tsx',
      errors: laneTest('x.e2e.test.tsx'),
    },
    {
      name: 'Should_Refuse_E2eNameTs_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.e2e.test.ts',
      errors: laneTest('x.e2e.test.ts'),
    },
    {
      name: 'Should_Refuse_E2eNameTsx_When_BesideTheSource',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/x.e2e.test.tsx',
      errors: laneTest('x.e2e.test.tsx'),
    },
    {
      name: 'Should_Refuse_LaneName_When_InsideANestedFolderUnderNestedTestsDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/order/__tests__/x.integration.test.ts',
      errors: laneTest('x.integration.test.ts'),
    },
    {
      name: 'Should_Refuse_LaneName_When_InsideAConfiguredSanctionedDir',
      code: SCENARIO,
      filename: '/repo/pkg/src/spec/x.integration.test.ts',
      options: [{ sanctionedDirs: ['spec'] }],
      errors: laneTest('x.integration.test.ts', 'spec'),
    },
    {
      name: 'Should_Refuse_GherkinRuntimeImport_When_NameIsAPlainUnitTest',
      code: `${GHERKIN}${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
      errors: laneTest('x.test.ts'),
    },
    {
      name: 'Should_Refuse_DifferentialRuntimeImport_When_NameIsAPlainUnitTest',
      code: `${DIFFERENTIAL}${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
      errors: laneTest('x.test.ts'),
    },
    {
      name: 'Should_Refuse_TraceRuntimeImport_When_NameIsAPlainUnitTest',
      code: `${TRACE}${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
      errors: laneTest('x.test.ts'),
    },
    {
      name: 'Should_Refuse_ConformanceRuntimeImport_When_NameIsAPlainUnitTest',
      code: `${CONFORMANCE}${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.test.ts',
      errors: laneTest('x.test.ts'),
    },
    {
      name: 'Should_Refuse_GherkinRuntimeImport_When_InsideANestedTestsDir',
      code: `${GHERKIN}${SCENARIO}`,
      filename: '/repo/pkg/src/order/__tests__/x.test.ts',
      errors: laneTest('x.test.ts'),
    },
    {
      name: 'Should_Refuse_TypeOnlyImport_When_TheFileNameNamesALane',
      code: `import type { Conformance } from '@systemfsoftware/conformance-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/__tests__/x.conformance.test.ts',
      errors: laneTest('x.conformance.test.ts'),
    },
    {
      name: 'Should_Refuse_TypeOnlyImport_When_TheFileNameNamesIntegration',
      code: `import type { Feature } from '@systemfsoftware/effect-gherkin-spec'\n${SCENARIO}`,
      filename: '/repo/pkg/src/order/x.integration.test.ts',
      errors: laneTest('x.integration.test.ts'),
    },
  ],
})
