import { injectTypes } from '@systemfsoftware/tsdown-config/inject-types'
import { quietBuild } from '@systemfsoftware/tsdown-config/quiet-build'
import { stagedDeclarations } from '@systemfsoftware/tsdown-config/staged-declarations'
import { defineConfig } from 'tsdown'

export default defineConfig(stagedDeclarations({
  ...quietBuild,
  entry: {
    index: './src/index.ts',
  },
  format: 'esm',
  tsconfig: './tsconfig.build.json',
  outExtensions: () => ({ js: '.mjs', dts: '.d.ts' }),
  exports: {
    devExports: '@systemfsoftware/source',
    customExports: injectTypes,
  },
  deps: {
    onlyBundle: false,
    neverBundle: [/^effect(?:\/|$)/u],
    onlyImport: [
      '@oxlint/plugins',
      '@pnpm/workspace.projects-reader',
      '@pnpm/workspace.root-finder',
      '@pnpm/workspace.workspace-manifest-reader',
    ],
  },
}))
