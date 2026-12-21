import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['src/__tests__/*.workflow.property.test.ts'],
      rules: {
        '@systemfsoftware/test-discipline/workflow-property-subject': 'off',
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
