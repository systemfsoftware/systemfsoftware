import { Effect, Schema as S } from 'effect'
import { MESSAGE, NESTED_TEST_DIR } from './path.config.js'

export const Options = S.Struct({
  sanctionedDirs: S.NonEmptyArray(S.String).pipe(
    S.withDecodingDefaultType(Effect.succeed([NESTED_TEST_DIR] as const)),
  ),
})

export type Options = S.Schema.Type<typeof Options>

export interface Detail {
  readonly expected: string
  readonly actual: string
  readonly fix: string
}

export const testFileInSrcDetail = (dir: string): Detail => ({
  expected:
    `src/**/${dir}/<stem>.test.ts beside the module it tests, or src/**/${dir}/<stem>.workflow.property.test.ts for a workflow property`,
  actual:
    `a test file under src/ that is neither the generated schema-laws.test.ts entry point nor a test inside a ${dir} directory`,
  fix:
    `a unit test of an exported function -> move it to src/<path>/${dir}/<stem>.test.ts beside the module it tests. A workflow law -> rename to <stem>.workflow.property.test.ts inside src/<path>/${dir}/. A test of a private function -> convert it to an in-source \`if (import.meta.vitest)\` block in the module it covers. A check that needs the built package or a real service -> an application folder. No arm matches -> delete this file`,
})

/** A file with the sanctioned name and place whose content selects no property lane. */
export const notAPropertyDetail = (dir: string): Detail => ({
  expected: testFileInSrcDetail(dir).expected,
  actual:
    `a <stem>.workflow.property.test.ts inside a ${dir} directory whose content is not a property test (no FastCheck import and no it.prop / it.effect.prop call, or a differential harness import)`,
  fix:
    `state each workflow law as it.prop(...) / it.effect.prop(...) over FastCheck arbitraries. A unit test -> rename to <stem>.test.ts inside src/<path>/${dir}/. A scenario or differential suite that needs the built package or a real service -> an application folder, named for the lane its imports select`,
})

export const propertyTestLocationDetail = (dir: string): Detail => ({
  expected:
    `src/**/${dir}/<stem>.workflow.property.test.ts — a property test one directory down from the workflow it covers, never beside it`,
  actual:
    `a property test under src/ that is not a single-segment <stem>.workflow.property.test.ts inside a ${dir} directory`,
  fix:
    `a workflow law -> rename to <stem>.workflow.property.test.ts inside src/<path>/${dir}/. A property test of a private function -> convert it to an in-source \`if (import.meta.vitest)\` block in the module it covers. A check that needs the built package or a real service -> an application folder. Relative imports shift one level when moving into ${dir}: ./<cell>.js -> ../<cell>.js`,
})

export const SCHEMA_TEST_DETAIL: Detail = {
  expected:
    'no authored test under this name — the generated schema-laws.test.ts carries the ruleOfSchemas pair for every exported schema',
  actual: 'an authored *.schema.test.ts restating generated coverage',
  fix:
    'delete it. The generated laws already state round-trip identity and encode stability. What they cannot state is rejection — every input they draw comes from the arbitrary the schema itself supplies — so a refusal belongs in an in-source if (import.meta.vitest) block in the schema file, never here',
}

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Under src/, a test file lives in a sanctioned test directory: a plain unit test <stem>.test.ts, or a single-segment <stem>.workflow.property.test.ts whose content is a property test, plus the generated schema-laws.test.ts entry point. Every test file outside the sanctioned directory is refused: a private function unit test becomes an in-source import.meta.vitest block, and a test that needs the built package or a real service moves to an application folder. The sanctioned directory list is the sanctionedDirs option, defaulting to the one directory this repo runs.',
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    testFileInSrc: MESSAGE,
    schemaTestInSrc: MESSAGE,
    propertyTestOutsideTestsDir: MESSAGE,
  },
} as const
