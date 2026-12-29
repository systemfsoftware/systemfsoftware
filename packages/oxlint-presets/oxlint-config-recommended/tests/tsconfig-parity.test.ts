import { readFile } from 'node:fs/promises'

import recommended, { entryRules, libraryRules } from '@systemfsoftware/oxlint-config-recommended'
import { expect, it } from 'vitest'

interface EffectPlugin {
  readonly diagnosticSeverity: Readonly<Record<string, string>>
}

interface EffectTsconfig {
  readonly compilerOptions: { readonly plugins: readonly EffectPlugin[] }
}

const withoutJsoncLineComments = (text: string): string =>
  text.replaceAll(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (match, quoted: string | undefined) => quoted ?? '')

const ruleNameOf = (diagnostic: string): string =>
  `effecttsgo/${
    diagnostic
      .replaceAll(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
      .toLowerCase()
  }`

const errorRulesOf = async (preset: string): Promise<readonly string[]> => {
  const text = await readFile(new URL(import.meta.resolve(`@systemfsoftware/tsconfig/${preset}`)), 'utf8')
  const tsconfig: EffectTsconfig = JSON.parse(withoutJsoncLineComments(text))
  return tsconfig.compilerOptions.plugins.flatMap((plugin) =>
    Object.entries(plugin.diagnosticSeverity).flatMap(([diagnostic, severity]) =>
      severity === 'error' ? [ruleNameOf(diagnostic)] : []
    )
  )
}

const configuredAsError = (value: unknown): boolean =>
  value === 'error' || (Array.isArray(value) && value[0] === 'error')

const pluginReplacements: Readonly<Record<string, string>> = {
  'effecttsgo/node-builtin-import': '@systemfsoftware/oxlint-plugin-effect-platform/no-direct-node',
}

const replacedInSource = (rule: string): boolean => {
  const replacement = pluginReplacements[rule]
  if (replacement === undefined) return false
  return (recommended.overrides ?? []).some((override) =>
    override.files?.includes('**/src/**') && configuredAsError(override.rules?.[replacement])
  )
}

const notEnforced = async (
  preset: string,
  rules: Readonly<Record<string, unknown>>,
): Promise<readonly string[]> =>
  (await errorRulesOf(preset))
    .filter((rule) => rules[rule] !== 'error' && !(preset === 'effect' && replacedInSource(rule)))
    .toSorted()

const printedButNotYetGated = ['effecttsgo/unstable-api-usage']

it.each([
  ['effect', libraryRules],
  ['effect/entrypoint', entryRules],
])('gates in Oxlint every Effect diagnostic the %s tsconfig preset sets to error', async (preset, rules) => {
  expect(await notEnforced(preset, rules)).toEqual(printedButNotYetGated)
})
