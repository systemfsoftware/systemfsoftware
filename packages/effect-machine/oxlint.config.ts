import recommended from '@systemfsoftware/oxlint-config-recommended'
import { defineConfig } from 'oxlint'

export default defineConfig({
  extends: [recommended],
  overrides: [
    {
      files: ['src/Runner.ts', 'src/internal/**/*.ts'],
      rules: {
        complexity: 'off',
      },
    },
  ],
})
