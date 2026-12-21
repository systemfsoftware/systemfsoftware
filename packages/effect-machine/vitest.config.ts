import { defineConfig, sharedConfig } from '@systemfsoftware/vitest-config'
import { resolve } from 'node:path'

export default defineConfig({
  ...sharedConfig,
  resolve: {
    ...sharedConfig.resolve,
    alias: [
      ...(Array.isArray(sharedConfig.resolve?.alias) ? sharedConfig.resolve.alias : []),
      {
        find: /^xstate$/,
        replacement: resolve(import.meta.dirname, '../../repos/xstate/packages/core/src/index.ts'),
      },
      {
        find: /^xstate\/durable$/,
        replacement: resolve(import.meta.dirname, '../../repos/xstate/packages/core/src/durable/index.ts'),
      },
      {
        find: /^@xstate\/effect$/,
        replacement: resolve(import.meta.dirname, '../../repos/xstate/packages/xstate-effect/src/index.ts'),
      },
    ],
  },
  test: {
    ...sharedConfig.test,
    name: 'unit',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    includeSource: ['src/**/*.ts'],
  },
})
