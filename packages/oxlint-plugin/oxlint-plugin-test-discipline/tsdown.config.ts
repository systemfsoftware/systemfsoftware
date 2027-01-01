import { injectTypes } from '@systemfsoftware/tsdown-config/inject-types'
import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { stagedDeclarations } from '@systemfsoftware/tsdown-config/staged-declarations'
import { defineConfig } from 'tsdown'

export default defineConfig(stagedDeclarations({
  ...quietBuild,
  entry: {
    index: './src/index.ts',
    'no-inline-suppression': './src/no-inline-suppression.ts',
  },
  format: 'esm',
  tsconfig: './tsconfig.build.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  exports: {
    devExports: '@systemfsoftware/source',
    customExports: ({ './no-inline-suppression': _bin, ...entries }) => injectTypes(entries),
    bin: { 'no-inline-suppression': './src/no-inline-suppression.ts' },
  },
  deps: {
    onlyBundle: false,
    neverBundle: [/^effect(?:\/|$)/u],
    onlyImport: ['@oxlint/plugins', 'oxc-parser'],
  },
}))
