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
      },
    },
    {
      files: ['src/Runner.ts', 'src/internal/**/*.ts'],
      rules: {
        complexity: 'off',
      },
    },
  ],
})
