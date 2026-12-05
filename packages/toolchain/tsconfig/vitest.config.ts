import { defaultClientConditions, defaultServerConditions } from 'vite'
import { defineConfig } from 'vitest/config'

// Vitest's own defineConfig: @systemfsoftware/vitest-config depends on this package, so importing it
// here would close a cycle. Both pipelines carry the source condition, as the shared config sets them.
export default defineConfig({
  resolve: { conditions: ['@systemfsoftware/source', ...defaultClientConditions] },
  ssr: { resolve: { conditions: ['@systemfsoftware/source', ...defaultServerConditions] } },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
