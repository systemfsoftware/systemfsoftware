import type { CompilerManifest } from '@systemfsoftware/cell-compiler'

export interface SharedConfig {
  [key: string]: unknown
  packageManager: 'pnpm'
  reporters: string[]
  htmlReporter: { fileName: string }
  jsonReporter: { fileName: string }
  coverageAnalysis: 'perTest'
  incremental: boolean
  incrementalFile: string
  ignorePatterns: string[]
  disableBail: boolean
  cleanTempDir: 'always'
  thresholds: { high: number; low: number; break: number }
  readonly mutate: readonly string[]
  concurrency?: string
}

export declare const mutationTargets: (manifest: CompilerManifest) => readonly string[]
export declare const sharedConfig: (manifest: CompilerManifest) => SharedConfig
