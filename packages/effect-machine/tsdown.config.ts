import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { resolve } from 'node:path'
import { defineConfig } from 'tsdown'

type ExportEntry = string | Record<string, string | undefined>

const injectTypes = (exports: Record<string, ExportEntry>): Record<string, ExportEntry> => {
  const entry = exports['.']
  if (typeof entry === 'string') {
    exports['.'] = { types: './dist/index.d.ts', default: entry }
  } else if (typeof entry === 'object' && Boolean(entry)) {
    const { default: defaultEntry, types: _existingTypes, ...rest } = entry
    let withDefault: Record<string, string> = {}
    if (typeof defaultEntry === 'string') {
      withDefault = { default: defaultEntry }
    }
    exports['.'] = { ...rest, types: './dist/index.d.ts', ...withDefault }
  }
  return exports
}

export default defineConfig({
  ...quietBuild,
  entry: { index: './src/mod.ts' },
  format: 'esm',
  alias: {
    '@xstate/effect': resolve(import.meta.dirname, '../../repos/xstate/packages/xstate-effect/src/index.ts'),
    'xstate/durable': resolve(import.meta.dirname, '../../repos/xstate/packages/core/src/durable/index.ts'),
    'xstate': resolve(import.meta.dirname, '../../repos/xstate/packages/core/src/index.ts'),
  },
  dts: true,
  exports: { devExports: '@systemfsoftware/source', customExports: injectTypes },
  tsconfig: './tsconfig.build.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  deps: { onlyBundle: false },
  define: { 'import.meta.vitest': 'undefined' },
})
