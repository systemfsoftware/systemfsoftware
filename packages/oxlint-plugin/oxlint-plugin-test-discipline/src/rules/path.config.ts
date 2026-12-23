export const TEST_BASENAME = /\.(?:test|spec)\.[cm]?tsx?$/

export const TYPE_TEST_BASENAME = /\.tst\.[cm]?tsx?$/

/**
 * Directory names that mark a tests tree: `tests/` at the package root and a
 * `__tests__` directory beside a module. A plain unit test may also sit beside
 * the module it covers anywhere under `src/`; `__tests__` is its conventional
 * directory, not the only sanctioned place.
 */
export const NESTED_TEST_DIR = '__tests__' as const
export const TEST_TREE_DIRS: ReadonlySet<string> = new Set(['tests', NESTED_TEST_DIR])

export const MODEL_SUFFIX = '.model.ts' as const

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
