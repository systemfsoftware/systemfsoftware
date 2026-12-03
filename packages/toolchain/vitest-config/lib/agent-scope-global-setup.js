/**
 * The agent-scope global setup: a thin shell that reads the environment and git for one test block
 * and throws the pure verdict's refusal. `defineConfig` prepends this file to every block that runs
 * tests, so an agent's out-of-scope run is refused before any test starts.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, join, relative } from 'node:path'

import { isAgentRun, scopeRefusal } from './agent-scope.js'

/** @typedef {'unit' | 'ci-only'} Tier */
/**
 * What one read of the repository reports about a package's changes.
 *
 * @typedef {{
 *   readonly known: true, readonly root: string, readonly paths: ReadonlyArray<string>
 * } | {
 *   readonly known: false, readonly cause: string
 * }} ChangeReport
 */
/**
 * The shell's inputs, overridable so a test can drive it without a repository.
 *
 * @typedef {{
 *   readonly env?: Readonly<Record<string, string | undefined>>,
 *   readonly packageName?: (packageDir: string) => string,
 *   readonly run?: (cwd: string, args: ReadonlyArray<string>) => string,
 * }} GlobalSetupDependencies
 */

/**
 * @param {string} text
 * @returns {ReadonlyArray<string>}
 */
const lines = (text) => text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0)

/**
 * @param {string} cwd
 * @param {ReadonlyArray<string>} args
 * @returns {string}
 */
const gitIn = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/**
 * @param {unknown} error
 * @returns {string}
 */
const causeOf = (error) => {
  const stderr = typeof error === 'object' && error !== null ? Reflect.get(error, 'stderr') : undefined
  const text = typeof stderr === 'string' && stderr.length > 0
    ? stderr
    : error instanceof Error
    ? error.message
    : 'git failed'
  return lines(text)[0] ?? 'git failed'
}

/**
 * The repository root and every path changed in a package: committed since the merge-base with
 * `origin/main`, staged, edited, untracked. A repository that cannot answer reports why, so the
 * verdict fails closed.
 *
 * @param {string} packageDir
 * @param {GlobalSetupDependencies['run']} run
 * @returns {ChangeReport}
 */
export const changedSinceOrigin = (packageDir, run = gitIn) => {
  try {
    const root = run(packageDir, ['rev-parse', '--show-toplevel']).trim()
    const base = run(packageDir, ['merge-base', 'HEAD', 'origin/main']).trim()
    const paths = [
      ...new Set([
        ...lines(run(packageDir, ['diff', '--name-only', base, 'HEAD'])),
        ...lines(run(packageDir, ['diff', '--name-only', '--cached'])),
        ...lines(run(packageDir, ['diff', '--name-only'])),
        ...lines(run(packageDir, ['ls-files', '--full-name', '--others', '--exclude-standard'])),
      ]),
    ]
    return { known: true, root, paths }
  } catch (error) {
    return { known: false, cause: causeOf(error) }
  }
}

/**
 * @param {string} packageDir
 * @returns {string}
 */
const readPackageName = (packageDir) => {
  try {
    const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
    const name = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'name') : undefined
    return typeof name === 'string' && name.length > 0 ? name : basename(packageDir)
  } catch {
    return basename(packageDir)
  }
}

/**
 * The global setup for one tier. In CI, and outside an agent run, it does nothing. In an agent run
 * it refuses a `ci-only` block, a package with no change against `origin/main`, and an unknown
 * change set.
 *
 * @param {Tier} tier
 * @param {GlobalSetupDependencies} dependencies
 * @returns {(project: import('vitest/node').TestProject) => Promise<void>}
 */
export const createAgentScopeGlobalSetup = (tier, dependencies = {}) => {
  const env = dependencies.env ?? process.env
  const run = dependencies.run ?? gitIn
  const packageName = dependencies.packageName ?? readPackageName
  return async (project) => {
    if (!isAgentRun(env)) return
    const packageDir = project.config.root
    const report = changedSinceOrigin(packageDir, run)
    /** @type {import('./agent-scope.js').Changed} */
    const changed = report.known ? { known: true, paths: report.paths } : report
    const refusal = scopeRefusal({
      isAgent: true,
      tier,
      packageDir: report.known ? relative(report.root, packageDir) || '.' : '.',
      packageName: packageName(packageDir),
      changed,
    })
    if (refusal !== null) throw new Error(refusal)
  }
}

export default createAgentScopeGlobalSetup('unit')
