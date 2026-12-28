import recommended, {
  nodeBuiltinAndServerStateImports,
  type PatternImportBan,
} from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

const vendoredRuntime = {
  regex: '^(?:xstate|@xstate)(?:/|$)|/repos/xstate/',
  message: 'Only src/internal/vendor-bridge.ts imports the vendored machine runtime.',
}

const withVendoredRuntime = ([severity, options]: PatternImportBan): PatternImportBan => [
  severity,
  { ...options, patterns: [...options.patterns, vendoredRuntime] },
]

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['src/**/*.ts'],
      rules: {
        'no-restricted-imports': withVendoredRuntime(nodeBuiltinAndServerStateImports),
      },
    },
    {
      files: ['src/internal/vendor-bridge.ts'],
      rules: {
        'no-restricted-imports': nodeBuiltinAndServerStateImports,
        'typescript/consistent-type-assertions': 'off',
        'typescript/no-unnecessary-type-assertion': 'off',
      },
    },
    {
      files: ['src/internal/**/*.ts'],
      rules: {
        complexity: 'off',
      },
    },
    {
      // In-source suites of `make` itself: they build sample workflows to run it on.
      files: ['src/internal/*-properties.ts'],
      rules: {
        '@systemfsoftware/oxlint-plugin-dmmf-workflow/make-file-location': 'off',
        '@systemfsoftware/oxlint-plugin-effect-schema/schema-declaration-location': 'off',
      },
    },
  ],
})
