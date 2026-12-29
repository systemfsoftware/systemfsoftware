import type { OxlintConfig, OxlintOverride } from 'oxlint'
import { entrypointInterpretsOnce } from './rules/entrypoint-interprets-once.js'
import { entrypointNoExports } from './rules/entrypoint-no-exports.js'
import { entrypointNoPromiseWrapper } from './rules/entrypoint-no-promise-wrapper.js'
import { entrypointNotImported } from './rules/entrypoint-not-imported.js'
import { noDirectNode } from './rules/no-direct-node.js'
import { noForcedAnswer } from './rules/no-forced-answer.js'
import { noLoggingInCatch } from './rules/no-logging-in-catch.js'
import { noLostCause } from './rules/no-lost-cause.js'
import { noNativeMapInEffect } from './rules/no-native-map-in-effect.js'
import { noNativeSetInEffect } from './rules/no-native-set-in-effect.js'
import { noNewWorkerWithWasmImport } from './rules/no-new-worker-with-wasm-import.js'
import { noUndeclaredDefect } from './rules/no-undeclared-defect.js'
import { noUnportedTimeSource } from './rules/no-unported-time-source.js'
import { nodeRuntimeNeedsEngines } from './rules/node-runtime-needs-engines.js'
import { runtimeConstructionPlacement } from './rules/runtime-construction-placement.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-effect-platform'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

/** The files that own the process timers, clocks, and randomness the rest of production source must reach through them. */
const PLATFORM_PORTS = [
  'packages/atom/effect-atom/src/internal/HostTimer.ts',
  // Per-case salt for globally unique W3C trace IDs (traces are read back from a shared remote store); drawn outside the kernel run.
  'packages/trace/trace-spec/src/Suite.ts',
  'packages/runner/vitest/src/internal/virtual-time.ts',
]

/** Files allowed to reach Node directly; a project adds its own platform files to this list. */
const PLATFORM_FILES: readonly string[] = []

const recommendedRules: NonNullable<OxlintConfig['rules']> = {
  [rule('entrypoint-interprets-once')]: 'error',
  [rule('entrypoint-no-exports')]: 'error',
  [rule('entrypoint-not-imported')]: 'error',
  [rule('entrypoint-no-promise-wrapper')]: 'error',
  [rule('runtime-construction-placement')]: 'error',
  [rule('no-forced-answer')]: 'error',
  [rule('no-logging-in-catch')]: 'error',
  [rule('no-lost-cause')]: 'error',
  [rule('no-native-map-in-effect')]: 'error',
  [rule('no-native-set-in-effect')]: 'error',
  [rule('no-new-worker-with-wasm-import')]: 'error',
  [rule('no-undeclared-defect')]: 'error',
  [rule('no-unported-time-source')]: ['error', { ports: [...PLATFORM_PORTS] }],
} as const

const platformOverrides: OxlintOverride[] = [
  {
    files: ['**/src/**', '**/*.test.ts'],
    rules: {
      [rule('no-direct-node')]: ['error', { platformFiles: [...PLATFORM_FILES] }],
    },
  },
  {
    files: ['**/__fixtures__/**', '**/fixtures/**', '**/testResources/**'],
    rules: { [rule('no-direct-node')]: 'off' },
  },
]

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'entrypoint-interprets-once': entrypointInterpretsOnce,
    'entrypoint-no-exports': entrypointNoExports,
    'entrypoint-not-imported': entrypointNotImported,
    'entrypoint-no-promise-wrapper': entrypointNoPromiseWrapper,
    'runtime-construction-placement': runtimeConstructionPlacement,
    'no-direct-node': noDirectNode,
    'no-forced-answer': noForcedAnswer,
    'no-logging-in-catch': noLoggingInCatch,
    'no-lost-cause': noLostCause,
    'no-native-map-in-effect': noNativeMapInEffect,
    'no-native-set-in-effect': noNativeSetInEffect,
    'no-new-worker-with-wasm-import': noNewWorkerWithWasmImport,
    'node-runtime-needs-engines': nodeRuntimeNeedsEngines,
    'no-undeclared-defect': noUndeclaredDefect,
    'no-unported-time-source': noUnportedTimeSource,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
      overrides: platformOverrides,
    },
  },
}
