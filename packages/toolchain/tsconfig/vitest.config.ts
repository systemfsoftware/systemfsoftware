import { defineConfig } from 'vitest/config'

// Vitest's own defineConfig: @systemfsoftware/vitest-config depends on this package, so importing it
// here would close a cycle.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
