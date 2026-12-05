import { defaultClientConditions, defaultServerConditions } from 'vite'
import { defineConfig } from 'vitest/config'

// Vitest's own defineConfig: @systemfsoftware/vitest-config depends on this package, so importing it
// here would close a cycle. Both keys carry the source condition, as the shared config sets them.
const sourceCondition = '@systemfsoftware/source'

export default defineConfig({
  resolve: { conditions: [...defaultClientConditions, sourceCondition] },
  ssr: { resolve: { conditions: [...defaultServerConditions, sourceCondition] } },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
