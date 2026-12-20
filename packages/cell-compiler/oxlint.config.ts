import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    { files: ['src/PureIR.ts'], rules: { complexity: 'off' } },
    {
      files: ['tests/__fixtures__/transitive-clock/**', 'tests/__fixtures__/dmmf-corpus/**'],
      rules: { 'effecttsgo/global-date': 'off' },
    },
    {
      files: ['tests/__fixtures__/pure-construction/**'],
      rules: { 'effecttsgo/global-date': 'off', 'effecttsgo/new-schema-class': 'off' },
    },
    {
      files: ['tests/__fixtures__/dynamic-escapes/**'],
      rules: {
        'effecttsgo/async-function': 'off',
        'effecttsgo/global-date': 'off',
        'effecttsgo/global-fetch': 'off',
        'effecttsgo/global-random': 'off',
        'effecttsgo/unnecessary-arrow-block': 'off',
        'no-eval': 'off',
        'typescript/no-implied-eval': 'off',
      },
    },
  ],
})
