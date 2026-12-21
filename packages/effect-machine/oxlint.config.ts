import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['src/**'],
      rules: {
        '@systemfsoftware/cell-architecture/ban-unknown': 'off',
        '@systemfsoftware/cell-architecture/internal-export-jsdoc': 'off',
        '@systemfsoftware/effect-schema/no-manual-tag-member': 'off',
        '@systemfsoftware/effect-schema/schema-declaration-location': 'off',
        'typescript/consistent-type-assertions': 'off',
        'typescript/no-non-null-assertion': 'off',
        'typescript/no-redundant-type-constituents': 'off',
        'typescript/no-unnecessary-condition': 'off',
        'eslint/complexity': 'off',
        'eslint/require-yield': 'off',
        'unicorn/no-useless-spread': 'off',
        'effecttsgo/any-unknown-in-error-context': 'off',
        'effecttsgo/unsafe-effect-type-assertion': 'off',
        'effecttsgo/missing-pipeable-signature': 'off',
        'effecttsgo/new-schema-class': 'off',
        'effecttsgo/unnecessary-fail-yieldable-error': 'off',
        'effecttsgo/schema-number': 'off',
        'effecttsgo/lazy-effect': 'off',
        'effecttsgo/prefer-typed-schema-decoder': 'off',
      },
    },
    {
      files: ['src/**/*.test.ts', 'tests/**', 'test-types/**'],
      rules: {
        '@systemfsoftware/cell-architecture/no-direct-tag-access': 'off',
        '@systemfsoftware/dmmf-workflow/make-file-location': 'off',
        '@systemfsoftware/effect-schema/schema-declaration-location': 'off',
        '@systemfsoftware/test-discipline/test-suffix-outside-src': 'off',
        '@systemfsoftware/test-discipline/tests-import-public-api': 'off',
        'effecttsgo/schema-number': 'off',
        'typescript/no-unnecessary-condition': 'off',
        'vitest/no-conditional-in-test': 'off',
      },
    },
  ],
})
