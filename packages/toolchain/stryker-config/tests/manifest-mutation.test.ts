import { type CompilerManifest, MarkerId, MarkerSymbol } from '@systemfsoftware/cell-compiler'
import { describe, expect, it } from 'vitest'
import { mutationTargets, sharedConfig } from '../lib/base.js'

const decision = (emittedPath: string): CompilerManifest['markers'][number] => ({
  role: 'decision',
  name: emittedPath,
  markerId: MarkerId.make(emittedPath),
  symbol: MarkerSymbol.make(emittedPath),
  sourcePath: 'src/example.workflow.ts',
  sourceSpan: { start: 0, end: 1 },
  emittedPath,
  schemaReferences: [],
  reachablePureSymbols: [],
})

const manifest: CompilerManifest = {
  version: 'cell-compiler/v2',
  sourcePaths: ['src/example.workflow.ts'],
  watchPaths: [],
  emittedPaths: ['dist/decision.mjs', 'dist/shell.mjs'],
  inputs: [],
  inputHash: 'a'.repeat(64),
  markers: [
    decision('dist/decision.mjs'),
    decision('dist/decision.mjs'),
    decision('dist/legacy.cjs'),
    { ...decision('dist/shell.mjs'), role: 'shell' },
    { ...decision('dist/process.mjs'), role: 'process' },
  ],
}

describe('manifest mutation targets', () => {
  it('selects unique decision ESM artifacts only', () => {
    expect(mutationTargets(manifest)).toEqual(['dist/decision.mjs'])
    expect(Object.isFrozen(mutationTargets(manifest))).toBe(true)
  })

  it('retains the shared mutation gates', () => {
    expect(sharedConfig(manifest).thresholds).toEqual({ high: 100, low: 80, break: 100 })
    expect(sharedConfig(manifest).mutate).toEqual(['dist/decision.mjs'])
  })
})
