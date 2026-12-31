import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption } from '@systemfsoftware/oxlint-rule-options'
import { MESSAGE, NESTED_TEST_DIR } from './path.config.js'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    sanctionedDirs: { type: 'array', items: { type: 'string' }, minItems: 1 },
  },
  additionalProperties: true,
} as const

const DEFAULTS = { sanctionedDirs: [NESTED_TEST_DIR] }

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return { sanctionedDirs: stringArrayOption(record['sanctionedDirs'], DEFAULT_OPTIONS.sanctionedDirs) }
}

export interface Detail {
  readonly expected: string
  readonly actual: string
  readonly fix: string
}

export const testFileInSrcDetail = (dir: string): Detail => ({
  expected:
    `src/**/${dir}/<stem>.test.ts or <stem>.test.tsx beside the module it tests (the segment before .test is no lane word), or src/**/${dir}/<stem>.workflow.property.test.ts for a workflow property`,
  actual:
    `a test file under src/ that is not a sanctioned plain unit test inside src/**/${dir}/ or a workflow property test`,
  fix:
    `a unit test of an exported function -> move it to src/<path>/${dir}/<stem>.test.ts or <stem>.test.tsx beside the module it tests. A workflow law -> rename to <stem>.workflow.property.test.ts inside src/<path>/${dir}/. A test of a private function -> convert it to an in-source \`if (import.meta.vitest)\` block in the module it covers. A check that needs a real service or the built package -> move it to the application's or test package's tests/ folder and drive the public surface. No arm matches -> delete this file`,
})

export const laneTestInSrcDetail = (dir: string): Detail => ({
  expected:
    `a plain unit test src/**/${dir}/<stem>.test.ts or <stem>.test.tsx with no lane word before .test, or a workflow property src/**/${dir}/<stem>.workflow.property.test.ts`,
  actual:
    'a test file under src/ named for a lane other than unit or property, or importing an integration, differential, trace or conformance harness at run time',
  fix:
    `if it needs a real service or the built package -> move it to the application's or test package's tests/ folder and drive the public surface. If it does not -> it is a unit test: drop the lane word and keep src/<path>/${dir}/<stem>.test.ts or <stem>.test.tsx beside the module it tests. A differential, trace or conformance harness is not a unit test: move it out of src/ to the tests/ folder of the application or test package and name it for the lane its imports select`,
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
      "Under src/, a test file lives in a sanctioned test directory: a plain unit test <stem>.test.ts or <stem>.test.tsx with no lane word before .test, or a single-segment <stem>.workflow.property.test.ts whose content is a property test, plus the generated schema-laws.test.ts entry point. A test named for the integration, differential, trace, conformance, runner or e2e lane is refused whatever it imports, and a test whose runtime imports select the behaviour, conformance, differential or trace lane is refused whatever its name; type-only imports pass. Every other test file outside the sanctioned directory is refused: a private function unit test becomes an in-source import.meta.vitest block, and a test that needs the built package or a real service moves to the application's or test package's tests/ folder. The sanctioned directory list is the sanctionedDirs option, defaulting to the one directory this repo runs.",
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    testFileInSrc: MESSAGE,
    laneTestInSrc: MESSAGE,
    schemaTestInSrc: MESSAGE,
    propertyTestOutsideTestsDir: MESSAGE,
  },
} as const
