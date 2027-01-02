import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { stagedDeclarations } from '@systemfsoftware/tsdown-config/staged-declarations'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'tsdown'
import { bend } from './lib/bend-plugin.ts'

type ExportEntry = string | Record<string, string | undefined>

const injectTypes = (
  exports: Record<string, ExportEntry>,
  { isPublish }: { readonly isPublish: boolean },
): Record<string, ExportEntry> => {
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
  for (
    const [subpath, name] of [['./module-check', 'module-check'], ['./module-check/vite', 'module-check-vite']] as const
  ) {
    exports[subpath] = {
      ...(isPublish ? {} : { '@systemfsoftware/source': `./src/${name}.ts` }),
      types: `./dist/${name}.d.ts`,
      default: `./dist/${name}.mjs`,
    }
  }
  return exports
}

const library = stagedDeclarations({
  ...quietBuild,
  entry: { index: './src/mod.ts' },
  plugins: [bend],
  format: 'esm',
  exports: {
    devExports: '@systemfsoftware/source',
    customExports: injectTypes,
  },
  tsconfig: './tsconfig.build.json',
  alias: {
    '@xstate/effect': fileURLToPath(
      new URL('../../repos/xstate/packages/xstate-effect/src/index.ts', import.meta.url),
    ),
    'xstate/durable': fileURLToPath(new URL('../../repos/xstate/packages/core/src/durable/index.ts', import.meta.url)),
    xstate: fileURLToPath(new URL('../../repos/xstate/packages/core/src/index.ts', import.meta.url)),
  },
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  deps: { onlyBundle: false },
  define: { 'import.meta.vitest': 'undefined' },
})

/** The private `@systemfsoftware/module-check`, bundled here so that it needs no npm name of its own. */
const moduleCheck = stagedDeclarations({
  ...quietBuild,
  entry: {
    'module-check': './src/module-check.ts',
    'module-check-vite': './src/module-check-vite.ts',
    'module-check-cli': './src/module-check-cli.ts',
  },
  format: 'esm',
  tsconfig: './tsconfig.module-check.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  deps: { neverBundle: ['oxc-parser'], onlyBundle: false },
  define: { 'import.meta.vitest': 'undefined' },
})

export default defineConfig([...library, ...moduleCheck])
