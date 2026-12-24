const forbidden = [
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
    doNotFollow: { path: ['node_modules', '^repos/'] },
    tsConfig: { fileName: 'packages/effect-machine/tsconfig.app.json' },
    exclude: {
      path: [
        '^packages/[^/]+/(?:dist|build|coverage)/',
        '^packages/[^/]+/[^/]+/(?:dist|build|coverage)/',
        '^packages/.*/(?:tests|test-types|__tests__|__fixtures__)/',
        '^packages/oxlint-presets/oxlint-config-recommended/(?:ui-state-fixture|outside-src-fixture)/',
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
