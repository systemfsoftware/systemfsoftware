import { defineConfig, sharedConfig } from '@systemfsoftware/vitest-config'
import { fileURLToPath } from 'node:url'
import { bend } from './lib/bend-plugin.ts'

const xstateCore = fileURLToPath(new URL('../../repos/xstate/packages/core/src/index.ts', import.meta.url))
const xstateDurable = fileURLToPath(new URL('../../repos/xstate/packages/core/src/durable/index.ts', import.meta.url))
const xstateEffect = fileURLToPath(new URL('../../repos/xstate/packages/xstate-effect/src/index.ts', import.meta.url))

export default defineConfig({
  ...sharedConfig,
  plugins: [bend],
  resolve: {
    ...sharedConfig.resolve,
    alias: [
      { find: /^xstate$/, replacement: xstateCore },
      { find: /^xstate\/durable$/, replacement: xstateDurable },
      { find: /^@xstate\/effect$/, replacement: xstateEffect },
      { find: 'effect/TestClock', replacement: '@systemfsoftware/vitest/TestClock' },
    ],
  },
  test: {
    ...sharedConfig.test,
    name: 'unit',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    includeSource: ['src/**/*.ts'],
  },
})
