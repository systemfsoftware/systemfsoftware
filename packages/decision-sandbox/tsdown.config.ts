import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { defineConfig } from 'tsdown'

type ExportEntry = string | Record<string, string | undefined>

const typesBySubpath: Record<string, string> = {
  '.': './dist/index.d.ts',
}

const withTypes = (exports: Record<string, ExportEntry>): Record<string, ExportEntry> => {
  delete exports['./bin']
  for (const [subpath, types] of Object.entries(typesBySubpath)) {
    const entry = exports[subpath]
    if (typeof entry === 'string') {
      exports[subpath] = { types, default: entry }
    } else if (typeof entry === 'object' && Boolean(entry)) {
      const { default: defaultEntry, types: _existingTypes, ...rest } = entry
      const withDefault: Record<string, string> = typeof defaultEntry === 'string'
        ? { default: defaultEntry }
        : {}
      exports[subpath] = { ...rest, types, ...withDefault }
    }
  }
  return exports
}

export default defineConfig({
  ...quietBuild,
  entry: {
    index: './src/index.ts',
    bin: './src/bin.ts',
  },
  format: 'esm',
  dts: true,
  tsconfig: './tsconfig.build.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  exports: {
    devExports: '@systemfsoftware/source',
    customExports: withTypes,
    bin: { 'decision-sandbox': './src/bin.ts' },
  },
  deps: {
    onlyBundle: false,
  },
})
