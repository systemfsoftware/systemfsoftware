import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['src/RemoteObservation.ts'],
      rules: {
        '@systemfsoftware/cell-architecture/no-direct-tag-access': 'off',
        '@systemfsoftware/dmmf-workflow/make-body-purity': 'off',
        '@systemfsoftware/dmmf-workflow/make-file-location': 'off',
        '@systemfsoftware/effect-schema/schema-declaration-location': 'off',
        'effecttsgo/unsafe-effect-type-assertion': 'off',
        'eslint/complexity': ['error', { max: 7 }],
        'typescript/consistent-type-assertions': 'off',
      },
    },
    {
      files: ['src/settle-remote-read.workflow.ts'],
      rules: {
        'eslint/complexity': ['error', { max: 2 }],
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
