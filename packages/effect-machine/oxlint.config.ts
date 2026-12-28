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
      // The one file that opens a closed workflow, which only a cast can do.
      files: ['src/internal/open-workflow.ts'],
      rules: { 'typescript/consistent-type-assertions': 'off' },
    },
    {
      files: ['src/internal/vendor-bridge.ts'],
      rules: {
        'no-restricted-imports': nodeBuiltinAndServerStateImports,
        'typescript/consistent-type-assertions': 'off',
        'typescript/no-unnecessary-type-assertion': 'off',
      },
    },
  ],
})
