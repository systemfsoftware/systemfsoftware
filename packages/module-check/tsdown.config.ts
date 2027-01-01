import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { stagedDeclarations } from '@systemfsoftware/tsdown-config/staged-declarations'
import { defineConfig } from 'tsdown'

type ExportEntry = string | Record<string, string | undefined>

const injectTypes = (exports: Record<string, ExportEntry>): Record<string, ExportEntry> => {
  for (const [subpath, name] of [['.', 'index'], ['./cli', 'cli'], ['./vite', 'vite']] as const) {
    const types = `./dist/${name}.d.ts`
    const entry = exports[subpath]
    if (typeof entry === 'string') {
      exports[subpath] = { types, default: entry }
    } else if (typeof entry === 'object') {
      const { default: defaultEntry, types: _existingTypes, ...rest } = entry
      const withDefault = typeof defaultEntry === 'string' ? { default: defaultEntry } : {}
      exports[subpath] = { ...rest, types, ...withDefault }
    }
  }
  return exports
}

export default defineConfig(stagedDeclarations({
  ...quietBuild,
  entry: {
    index: './src/mod.ts',
    vite: './src/vite.ts',
    cli: './src/cli.ts',
  },
  format: 'esm',
  tsconfig: './tsconfig.build.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  exports: {
    devExports: '@systemfsoftware/source',
    customExports: injectTypes,
    bin: {
      'module-check': './src/cli.ts',
    },
  },
  deps: { onlyBundle: false },
  define: { 'import.meta.vitest': 'undefined' },
}))
