const core = [
  'packages/effect-cell-types',
  'packages/toolchain/tsconfig',
  'packages/toolchain/tsdown-config',
  'packages/toolchain/vitest-config',
  'packages/toolchain/stryker-config',
  'packages/oxlint-presets/oxlint-config-recommended',
  'packages/oxlint-presets/oxlint-config-cell-architecture',
  'packages/oxlint-presets/oxlint-config-dmmf',
  'packages/oxlint-presets/oxlint-config-rule-authoring',
  'packages/oxlint-plugin/oxlint-plugin-cell-architecture',
  'packages/oxlint-plugin/oxlint-plugin-dmmf-workflow',
  'packages/oxlint-plugin/oxlint-plugin-effect-platform',
  'packages/oxlint-plugin/oxlint-plugin-effect-schema',
  'packages/oxlint-plugin/oxlint-plugin-test-discipline',
  'packages/oxlint-plugin/import-origin',
  'packages/oxlint-plugin/make-boundary',
]

const harness = [
  'packages/runner/vitest',
  'packages/runner/vitest-conformance',
  'packages/sim/effect-sim-kernel',
  'packages/sim/effect-sim-kernel-tests',
  'packages/sim/conformance-spec',
  'packages/effect-spec-runtime',
  'packages/gherkin/effect-gherkin-spec',
  'packages/alchemy-stack-layer',
]

const specTrace = [
  'packages/trace/trace-taxonomy',
  'packages/trace/trace-spec',
  'packages/sim/differential-spec',
]

const packageScope = (folders) => `^(?:${folders.join('|')})/`
const productionSource = (folders) => `^(?:${folders.join('|')})/(?:src|lib)/`
const strykerTestConfigs = '^packages/(?:sim/differential-spec|trace/trace-spec)/stryker\\.config\\.ts$'

const forbidden = [
  {
    name: 'core-reaches-harness',
    comment: 'Core packages must not import harness packages at runtime.',
    severity: 'error',
    from: { path: productionSource(core) },
    to: { path: packageScope(harness), dependencyTypesNot: ['type-only', 'dynamic-import'] },
  },
  {
    name: 'core-reaches-spec-trace',
    comment: 'Core packages must not import spec-trace packages at runtime.',
    severity: 'error',
    from: { path: productionSource(core) },
    to: { path: packageScope(specTrace), dependencyTypesNot: ['type-only', 'dynamic-import'] },
  },
  {
    name: 'harness-reaches-core',
    comment: 'Harness packages must not import core packages at runtime.',
    severity: 'error',
    from: { path: productionSource(harness) },
    to: { path: packageScope(core), dependencyTypesNot: ['type-only', 'dynamic-import'] },
  },
  {
    name: 'harness-reaches-spec-trace',
    comment: 'Harness packages must not import spec-trace packages at runtime.',
    severity: 'error',
    from: { path: productionSource(harness) },
    to: { path: packageScope(specTrace), dependencyTypesNot: ['type-only', 'dynamic-import'] },
  },
  {
    name: 'no-unresolvable-import',
    comment: 'A production import must resolve so the boundary rules can see its target.',
    severity: 'error',
    from: {},
    to: { couldNotResolve: true },
  },
]

module.exports = {
  forbidden,
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: [
        '^packages/[^/]+/(?:dist|build|coverage)/',
        '^packages/[^/]+/[^/]+/(?:dist|build|coverage)/',
        '^packages/.*/(?:tests|test-types|__tests__|__fixtures__)/',
        '^packages/oxlint-presets/oxlint-config-recommended/(?:ui-state-fixture|outside-src-fixture)/',
        strykerTestConfigs,
        '^packages/.*\\.(?:test|spec)\\.[cm]?[jt]sx?$',
      ],
    },
    tsPreCompilationDeps: 'specify',
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@systemfsoftware/source', 'import', 'types', 'node', 'default'],
      mainFields: ['module', 'main', 'types'],
    },
    skipAnalysisNotInRules: true,
    cache: {
      folder: 'node_modules/.cache/dependency-cruiser',
      strategy: 'content',
    },
  },
}
