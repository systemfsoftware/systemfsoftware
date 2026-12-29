export const TEST_BASENAME = /\.(?:test|spec)\.[cm]?tsx?$/

export const INTEGRATION_TEST_BASENAME = /\.integration\.test\.tsx?$/u

export const TYPE_TEST_BASENAME = /\.tst\.[cm]?tsx?$/

/**
 * Directory names that mark a tests tree: `tests/` at the package root and a
 * `__tests__` directory beside a module.
 */
export const NESTED_TEST_DIR = '__tests__' as const
export const TEST_TREE_DIRS: ReadonlySet<string> = new Set(['tests', NESTED_TEST_DIR])
export const FIXTURES_DIR = '__fixtures__' as const
export const TEST_DIR = 'test' as const

/** Folders a library holds none of; `test/` under `src/` may be a module name. */
export const TEST_FOLDER_DIRS: ReadonlySet<string> = new Set(['tests', TEST_DIR, FIXTURES_DIR])

export const PROPERTY_SUFFIX = '.property.test.ts' as const

export const MODEL_SUFFIX = '.model.ts' as const

/**
 * The one test file the taxonomy sanctions by name rather than by suffix: the
 * entry point the schema-laws Vite plugin rewrites, whose generated
 * `ruleOfSchemas` pair covers every exported schema in the package.
 */
export const SCHEMA_LAWS_BASENAME = 'schema-laws.test.ts' as const

/**
 * Forbidden outright. A schema's laws are generated, so a hand-written
 * `*.schema.test.ts` only ever restates coverage that already exists.
 */
export const SCHEMA_SUFFIX = '.schema.test.ts' as const

/**
 * The one property-test basename sanctioned under `src/`: a single-segment
 * stem, then `.workflow.property.test.ts`, beside the `<stem>.workflow.ts` it
 * covers. Every other test file under `src/` is banned; a kernel, policy, or
 * schema suite has no file home and becomes an in-source `import.meta.vitest`
 * block in the module it covers.
 */
export const WORKFLOW_TEST_BASENAME = /^[^.]+\.workflow\.property\.test\.ts$/

export const GHERKIN_PACKAGE = '@systemfsoftware/effect-gherkin-spec' as const

export const DIFFERENTIAL_PACKAGE = '@systemfsoftware/differential-spec' as const

export const CONFORMANCE_PACKAGE = '@systemfsoftware/conformance-spec' as const

export const TRACE_SPEC_PACKAGE = '@systemfsoftware/trace-spec' as const

export const LAWFUL_RUNNER = '@systemfsoftware/vitest' as const

export const FOREIGN_VITEST_SOURCES: Record<string, true> = {
  'vitest': true,
  '@effect/vitest': true,
}

/** Runners a harness-owned test (Gherkin, conformance, differential) must not import directly. */
export const FOREIGN_RUNNERS: Record<string, true> = {
  ...FOREIGN_VITEST_SOURCES,
  [LAWFUL_RUNNER]: true,
}

/** fast-check calls that run a property themselves instead of handing an arbitrary to a harness. */
export const RAW_FC_METHODS: Record<string, true> = { assert: true, check: true, property: true, asyncProperty: true }

export const RUNNER_NAMES: ReadonlySet<string> = new Set(['it', 'test', 'describe'])

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const ABSENCE_MESSAGE =
  '{{name}} is untested. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const
