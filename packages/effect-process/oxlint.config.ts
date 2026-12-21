import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['**/src/**/*.ts'],
      rules: {
        '@systemfsoftware/oxlint-plugin-effect-schema/schema-declaration-location': 'off',
        '@systemfsoftware/oxlint-plugin-effect-schema/schema-file-exports-schemas-only': 'off',
        '@systemfsoftware/oxlint-plugin-effect-schema/schema-file-imports-pure-modules-only': 'off',
      },
    },
    {
      files: ['**/src/**/*.ts', '**/tests/**/*.ts', '**/test-types/**/*.ts'],
      rules: { 'effecttsgo/deterministic-keys': 'off' },
    },
    {
      files: ['**/tests/**/*.ts'],
      rules: { '@systemfsoftware/oxlint-plugin-test-discipline/test-suffix-outside-src': 'off' },
    },
  ],
})
