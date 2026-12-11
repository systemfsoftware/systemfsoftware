/**
 * The agent-scope decision: who counts as an agent, which run a tier allows, the refusal a blocked
 * run throws, and the packages a coverage check names. Every function here is pure; the global
 * setup and the CLI read the environment, git and disk and pass the result in.
 */

/** @typedef {'unit' | 'ci-only'} Tier */
/**
 * A package's changes against `origin/main`: the paths git reported, or the cause it could not.
 *
 * @typedef {{
 *   readonly known: true, readonly paths: ReadonlyArray<string>
 * } | {
 *   readonly known: false, readonly cause: string
 * }} Changed
 */
/**
 * @typedef {{
 *   readonly isAgent: boolean,
 *   readonly tier: Tier,
 *   readonly packageDir: string,
 *   readonly packageName: string,
 *   readonly changed: Changed,
 * }} ScopeInput
 */
/**
 * One workspace package as the coverage check reads it.
 *
 * @typedef {{
 *   readonly name: string,
 *   readonly testScript: string | undefined,
 *   readonly configText: string | undefined,
 * }} WorkspacePackage
 */

const prefix = '[@systemfsoftware/vitest-config]'

const configuredPackage = '@systemfsoftware/vitest-config'

/**
 * Whether a run belongs to a coding agent: `AGENT` or `CLAUDECODE` is present and non-empty, and
 * `GITHUB_ACTIONS` is not `true`. A CI run is never an agent run.
 *
 * @param {Readonly<Record<string, string | undefined>>} env
 * @returns {boolean}
 */
export const isAgentRun = (env) => {
  const marker = env['AGENT']
  const claude = env['CLAUDECODE']
  const named = (marker !== undefined && marker.length > 0) || (claude !== undefined && claude.length > 0)
  return named && env['GITHUB_ACTIONS'] !== 'true'
}

/**
 * Whether a git-reported path lies inside the package directory, both repo-root-relative and
 * posix-separated. The repository root itself is touched by any change.
 *
 * @param {ReadonlyArray<string>} paths
 * @param {string} packageDir
 * @returns {boolean}
 */
const touches = (paths, packageDir) => {
  const dir = packageDir.replace(/^\.\/+/u, '').replace(/\/+$/u, '')
  if (dir === '' || dir === '.') return paths.length > 0
  const child = `${dir}/`
  return paths.some((path) => path === dir || path.startsWith(child))
}

/**
 * Why an agent's run is refused, or null when it may run. A `ci-only` block never runs outside CI;
 * an unchanged package has nothing to run; an unknown change set fails closed. Every refusal names
 * what was refused, why, and the next command.
 *
 * @param {ScopeInput} input
 * @returns {string | null}
 */
export const scopeRefusal = ({ isAgent, tier, packageDir, packageName, changed }) => {
  if (!isAgent) return null
  if (tier === 'ci-only') {
    return `${prefix} Refusing ${packageName}: it is marked ci-only, so it never runs outside CI. ` +
      'Push and let CI run it.'
  }
  if (!changed.known) {
    return `${prefix} Refusing ${packageName}: its changes against origin/main are unknown (${changed.cause}). ` +
      'Run `git fetch origin main` and retry.'
  }
  if (!touches(changed.paths, packageDir)) {
    return `${prefix} Refusing ${packageName}: it has no change against origin/main. ` +
      'Change it first, or push and let CI run the full gate.'
  }
  return null
}

/**
 * Why an agent's run of a whole-repository gate is refused, or null when it may run. The consumer
 * owns its package manager and task runner, so the scoped command comes from the caller (`instead`);
 * without one the refusal names no command.
 *
 * @param {{ readonly isAgent: boolean, readonly gate: string, readonly instead?: string | undefined }} input
 * @returns {string | null}
 */
export const gateRefusal = ({ isAgent, gate, instead }) =>
  isAgent
    ? `${prefix} Refusing the ${gate} gate for an agent run outside CI. ` +
      (instead === undefined
        ? `Run ${gate} for only the package you changed, or push and let CI run the gate.`
        : `Run \`${instead}\` for the package you changed, or push and let CI run the gate.`)
    : null

/**
 * Whether a package's `test` script invokes vitest, rather than another runner or a script of its own.
 *
 * @param {string | undefined} script
 * @returns {boolean}
 */
const runsVitest = (script) => script !== undefined && /(?:^|[\s;&|="'()])vitest(?:$|[\s;&|)"'])/u.test(script)

/**
 * Whether a config text imports `defineConfig` from this package. A named import or a destructured
 * require/import counts; importing another export, or another package's `defineConfig`, does not.
 *
 * @param {string | undefined} text
 * @returns {boolean}
 */
export const importsDefineConfig = (text) => {
  if (text === undefined) return false
  const specifier = configuredPackage.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const named = new RegExp(
    `(?:import|export)[^;]*\\bdefineConfig\\b[^;]*from\\s*['"]${specifier}['"]`,
    'su',
  )
  const required = new RegExp(
    `(?:const|let|var)\\s*\\{[^}]*\\bdefineConfig\\b[^}]*\\}\\s*=\\s*(?:await\\s+)?(?:require\\(\\s*['"]${specifier}['"]\\s*\\)|import\\(\\s*['"]${specifier}['"]\\s*\\))`,
    'u',
  )
  return named.test(text) || required.test(text)
}

/**
 * The packages whose `test` script runs vitest but whose Vitest config does not take
 * `defineConfig` from this package.
 *
 * @param {ReadonlyArray<WorkspacePackage>} packages
 * @returns {ReadonlyArray<string>}
 */
export const coverageGaps = (packages) =>
  packages
    .filter((entry) => runsVitest(entry.testScript) && !importsDefineConfig(entry.configText))
    .map((entry) => entry.name)
