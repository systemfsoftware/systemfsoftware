import { CompilerManifest } from '@systemfsoftware/cell-compiler'
import { sharedConfig } from '@systemfsoftware/stryker-config'
import { Result, Schema } from 'effect'
import { readFile } from 'node:fs/promises'

const manifest = Result.getOrThrow(
  Schema.decodeUnknownResult(Schema.fromJsonString(CompilerManifest))(
    await readFile(new URL('./artifacts/workflows/manifest.json', import.meta.url), 'utf8'),
  ),
)

const config = {
  ...sharedConfig(manifest),
  testRunner: {
    plugin: '@systemfsoftware/stryker-js-vitest-runner',
    options: { configFile: 'vitest.config.ts', dir: '.', related: true },
  },
  checkers: [
    {
      plugin: '@systemfsoftware/stryker-js-typescript-checker',
      options: { prioritizePerformanceOverAccuracy: true },
    },
  ],
  ignorers: [
    '@systemfsoftware/stryker-ignorer-effect-schema-declarations',
    '@systemfsoftware/stryker-ignorer-in-source-vitest-block',
  ],
  thresholds: { high: 100, low: 100, break: 100 },
  dryRunTimeoutMinutes: 10,
  ignorePatterns: [],
}

export default config
