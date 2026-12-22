import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      // Closing an observation window shuts down the OpenTelemetry provider, and no machine runs there.
      files: ['src/observation-window.handle.ts'],
      rules: {
        '@systemfsoftware/dmmf-workflow/work-belongs-to-ports': 'off',
      },
    },
    {
      files: ['tests/**'],
      rules: {
        'vitest/expect-expect': [
          'error',
          { assertFunctionNames: ['expect', 'Contract.check', 'Contract.verdictCheck', 'check', 'verdictCheck'] },
        ],
      },
    },
  ],
})
