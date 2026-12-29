import { presets as tsgoPresets } from '@effect/tsgo/oxlint-presets'
import cellArchitectureConfig, { jsPlugins as cellJsPlugins } from '@systemfsoftware/oxlint-config-cell-architecture'
import dmmfConfig, { jsPlugins as dmmfJsPlugins } from '@systemfsoftware/oxlint-config-dmmf'
import { ignorePatterns } from '@systemfsoftware/oxlint-config-rule-authoring'
import effectPlatform from '@systemfsoftware/oxlint-plugin-effect-platform'
import testDiscipline from '@systemfsoftware/oxlint-plugin-test-discipline'
import type { OxlintConfig, OxlintOverride } from 'oxlint'

export const promoteWarnToError = (rules: Record<string, unknown> | undefined): Record<string, 'error' | 'off'> => {
  const out: Record<string, 'error' | 'off'> = {}
  if (!rules) return out
  for (const [key, severity] of Object.entries(rules)) {
    if (severity === 'warn' || severity === 'error') out[key] = 'error'
    else if (severity === 'off') out[key] = 'off'
    else if (Array.isArray(severity) && (severity[0] === 'warn' || severity[0] === 'error')) out[key] = 'error'
    else if (Array.isArray(severity) && severity[0] === 'off') out[key] = 'off'
  }
  return out
}

const effectPlatformJsPlugin = import.meta.resolve('@systemfsoftware/oxlint-plugin-effect-platform')

export const jsPlugins: readonly string[] = [
  ...dmmfJsPlugins,
  ...cellJsPlugins,
  import.meta.resolve('@systemfsoftware/oxlint-plugin-test-discipline'),
  effectPlatformJsPlugin,
]

export const plugins: NonNullable<OxlintConfig['plugins']> = [
  'typescript',
  'import',
  'unicorn',
  'vitest',
  'jsdoc',
  'node',
  'oxc',
  'promise',
  'effecttsgo',
]

export const options: NonNullable<OxlintConfig['options']> = {
  typeAware: true,
}

// Off, not warn: a warning fails no command. Packages here build on Effect's unstable modules (ai, rpc,
// http, socket, process, cluster, Arbitrary) on purpose: `pnpm turbo run lint --continue` on 2026-10-08
// reported 898 unstable-api-usage findings in 11 packages, so `error` would fail all 11. The extended
// configs turn the rule on for every path, so it is set off here and again after the presets in the overrides.
// Effect marks some modules (effect/ai/AgUiSchema among them) `@stability experimental`; the repository
// owner never opted into failing on their use, so experimental-api-usage is off alongside unstable-api-usage.
const unstableApiUsage = {
  'effecttsgo/unstable-api-usage': 'off',
  'effecttsgo/experimental-api-usage': 'off',
} as const

export interface ImportPattern {
  readonly group?: string[]
  readonly regex?: string
  readonly message: string
}

export type PatternImportBan = ['error', { readonly patterns: ImportPattern[] }]

const serverStateLibraries = [
  '@tanstack/react-query',
  '@tanstack/react-query-devtools',
  '@tanstack/react-query-persist-client',
  '@tanstack/react-query-next-experimental',
  'react-query',
  'swr',
  'urql',
  '@apollo/client/react',
  '@reduxjs/toolkit/query/react',
  '@trpc/react-query',
  '@trpc/tanstack-react-query',
]

const serverStatePatterns: ImportPattern[] = [
  {
    group: serverStateLibraries.flatMap((name) => [name, `${name}/**`]),
    message:
      'ui-state/server-data-lives-in-atoms: React server-state libraries are forbidden — read server data through effect-atom runtime atoms (appRuntime.atom, useAtomValue) over Effect services.',
  },
]

export const serverStateImports: PatternImportBan = ['error', { patterns: serverStatePatterns }]

/** The server-state ban; Node builtins are refused by the effect-platform plugin's `no-direct-node` rule. */
export const nodeBuiltinAndServerStateImports: PatternImportBan = serverStateImports

export const rules: NonNullable<OxlintConfig['rules']> = {
  ...testDiscipline.configs.recommended.rules,
  ...unstableApiUsage,
  'no-restricted-imports': serverStateImports,
}

const testFilePatterns = [
  '**/*.test.ts',
  '**/*.spec.ts',
  '**/__tests__/**',
  '**/tests/**',
] as const

const entryFilePatterns = [...testFilePatterns, '**/test-types/**', '**/examples/**'] as const

// Every @effect/tsgo preset is on. A rule listed here still has findings in this repo, counted at
// the @effect/tsgo 0.69.0 upgrade; the PR that fixes a rule's findings deletes its line.
const tsgoRulesPendingAdoption: ReadonlyArray<string> = [
  'effecttsgo/prefer-effect-array', // 609
  'effecttsgo/prefer-effect-string', // 177
  'effecttsgo/prefer-effect-record', // 63
  'effecttsgo/api-stability-leak', // 50
  'effecttsgo/missing-concurrency-option', // 37
  'effecttsgo/strict-effect-provide', // 24
  'effecttsgo/yield-in-call-argument', // 15
  'effecttsgo/prefer-schema-type-property', // 12
  'effecttsgo/map-map-error-to-map-both', // 1
  'effecttsgo/prefer-effect-number',
  'effecttsgo/no-static-layer-on-service',
]

const tsgoRulesThatBanDataTypes: ReadonlyArray<string> = ['effecttsgo/prefer-schema-tagged-error']

const everyTsgoRule = Object.assign({}, ...Object.values(tsgoPresets).map((preset) => promoteWarnToError(preset.rules)))

// Effect-native checks that mirror the language-service diagnostics @systemfsoftware/tsconfig sets to
// "error". Listed by name, not only through the presets: `prefer-schema-over-json` is in no @effect/tsgo
// preset, and a preset can lower a severity in a release without this config noticing.
const effectNativeRules = {
  'effecttsgo/global-json': 'error',
  'effecttsgo/global-json-in-effect': 'error',
  'effecttsgo/prefer-schema-over-json': 'error',
  'effecttsgo/global-fetch': 'error',
  'effecttsgo/global-fetch-in-effect': 'error',
  'effecttsgo/crypto-random-uuid': 'error',
  'effecttsgo/crypto-random-uuid-in-effect': 'error',
  'effecttsgo/global-random': 'error',
  'effecttsgo/global-random-in-effect': 'error',
  'effecttsgo/global-console': 'error',
  'effecttsgo/global-console-in-effect': 'error',
  'effecttsgo/process-env-in-effect': 'error',
  'effecttsgo/try-catch-in-effect-gen': 'error',
} as const

const adoptedTsgoRules = Object.fromEntries(
  Object.entries(everyTsgoRule).filter(([rule]) =>
    !tsgoRulesPendingAdoption.includes(rule) && !tsgoRulesThatBanDataTypes.includes(rule)
  ),
)

export const libraryRules: NonNullable<OxlintConfig['rules']> = {
  ...adoptedTsgoRules,
  ...effectNativeRules,
  ...effectPlatform.configs.recommended.rules,
  ...unstableApiUsage,
  'effecttsgo/global-date-in-effect': 'error',
  'effecttsgo/global-timers-in-effect': 'error',
  'effecttsgo/new-promise': 'error',
  'effecttsgo/strict-boolean-expressions': 'error',
  'effecttsgo/missing-pipeable-signature': 'error',
  'effecttsgo/missed-pipeable-opportunity': 'error',
  'effecttsgo/process-env': 'error',
  'effecttsgo/any-unknown-in-error-context': 'error',
  'effecttsgo/global-date': 'error',
  'effecttsgo/global-timers': 'error',
  // The effect-platform plugin's no-direct-node rule reports every Node reach with the exact Effect replacement.
  'effecttsgo/node-builtin-import': 'off',
}

export const entryRules: NonNullable<OxlintConfig['rules']> = {
  ...libraryRules,
}

const observerOverrides: NonNullable<OxlintConfig['overrides']> = [
  {
    files: [...testFilePatterns],
    rules: {
      'vitest/expect-expect': 'error',
      'vitest/valid-expect': 'error',
      'vitest/no-conditional-in-test': 'error',
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/no-identical-title': 'error',
    },
  },
]

const fetchInComponentsMessage =
  'ui-state/components-perform-no-io: a .tsx module performs no I/O — reach the server through an Effect service in a .ts module, read through an effect-atom runtime atom.'

export interface RestrictedGlobal {
  readonly name: string
  readonly message: string
}

export type RestrictedGlobalsBan = ['error', ...RestrictedGlobal[]]

export interface RestrictedProperty {
  readonly object: string
  readonly property: string
  readonly message: string
}

export type RestrictedPropertiesBan = ['error', ...RestrictedProperty[]]

export const fetchInComponentsGlobals: RestrictedGlobalsBan = ['error', {
  name: 'fetch',
  message: fetchInComponentsMessage,
}]

const fetchInComponentsEntries: RestrictedProperty[] = ['globalThis', 'window', 'self'].map((object) => ({
  object,
  property: 'fetch',
  message: fetchInComponentsMessage,
}))

export const fetchInComponentsProperties: RestrictedPropertiesBan = ['error', ...fetchInComponentsEntries]

const fetchInComponentsOverride: OxlintOverride = {
  files: ['**/*.tsx'],
  rules: {
    'no-restricted-globals': fetchInComponentsGlobals,
    'no-restricted-properties': fetchInComponentsProperties,
  },
}

const storyScreenshotEntries: RestrictedProperty[] = [{
  object: 'page',
  property: 'screenshot',
  message:
    'storybook-testing/visual-evidence-comes-from-the-runner: a story file never calls page.screenshot — the runner captures each story through one hook run for every story.',
}]

export const storyScreenshotProperties: RestrictedPropertiesBan = ['error', ...storyScreenshotEntries]

export const fetchAndStoryScreenshotProperties: RestrictedPropertiesBan = [
  'error',
  ...fetchInComponentsEntries,
  ...storyScreenshotEntries,
]

const storyScreenshotOverrides: OxlintOverride[] = [
  { files: ['**/*.stories.ts'], rules: { 'no-restricted-properties': storyScreenshotProperties } },
  { files: ['**/*.stories.tsx'], rules: { 'no-restricted-properties': fetchAndStoryScreenshotProperties } },
]

const recommendedConfig: OxlintConfig = {
  extends: [dmmfConfig, cellArchitectureConfig],
  plugins: [...plugins],
  jsPlugins: [...jsPlugins],
  options: { ...options },
  rules: { ...rules },
  categories: { correctness: 'error' },
  ignorePatterns: [...ignorePatterns],
  overrides: [
    ...observerOverrides,
    { files: ['**/src/**'], rules: libraryRules },
    { files: [...entryFilePatterns], rules: entryRules },
    ...effectPlatform.configs.recommended.overrides,
    fetchInComponentsOverride,
    ...storyScreenshotOverrides,
  ],
}

export default recommendedConfig
