import ruleAuthoring from '@systemfsoftware/oxlint-config-rule-authoring'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [ruleAuthoring],
  overrides: [
    {
      files: ['src/**/*.ts'],
      excludeFiles: ['**/__tests__/**', '**/*.test.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                regex: '^effect(?:/|$)',
                message:
                  'Shipped plugin source must load without effect: keep effect as a devDependency for tests, and read rule options with @systemfsoftware/oxlint-rule-options.',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['**/__tests__/_guards.test.ts'],
      rules: {
        'typescript/consistent-type-assertions': 'off',
      },
    },
  ],
})
