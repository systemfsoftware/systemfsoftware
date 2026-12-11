#!/usr/bin/env node
/**
 * The agent-scope command. `refuse-gate <name>` stops an agent from running a whole-repository gate
 * outside CI; `coverage` names each package whose test script runs vitest without this package's
 * `defineConfig`. Every decision is made by `agent-scope.js`; this file only reads and reports.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { coverageGaps, gateRefusal, isAgentRun } from './agent-scope.js'

const usage =
  'usage: agent-scope refuse-gate <name> [--instead <scoped command>] | <package dirs, one per line> | agent-scope coverage'

const configFiles = [
  'vitest.config.ts',
  'vitest.config.mts',
  'vitest.config.js',
  'vitest.config.mjs',
  'vitest.config.cts',
  'vitest.config.cjs',
  'vite.config.ts',
  'vite.config.mts',
  'vite.config.js',
  'vite.config.mjs',
  'vite.config.cts',
  'vite.config.cjs',
]

/**
 * @param {unknown} value
 * @param {string} key
 * @returns {string | undefined}
 */
const stringField = (value, key) => {
  const field = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  return typeof field === 'string' ? field : undefined
}

/**
 * @param {string} dir
 * @returns {string | undefined}
 */
const configTextIn = (dir) => {
  for (const name of configFiles) {
    try {
      return readFileSync(join(dir, name), 'utf8')
    } catch {
      continue
    }
  }
  return undefined
}

/**
 * The workspace packages in the given directories, as the coverage check reads them. The consumer
 * lists its own packages (its package manager is its business) and pipes the directories in.
 *
 * @param {ReadonlyArray<string>} dirs
 * @returns {ReadonlyArray<import('./agent-scope.js').WorkspacePackage>}
 */
const workspacePackages = (dirs) => {
  /** @type {Array<import('./agent-scope.js').WorkspacePackage>} */
  const packages = []
  for (const dir of dirs) {
    let manifest
    try {
      manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    } catch {
      continue
    }
    const name = stringField(manifest, 'name')
    if (name === undefined) continue
    const testScript = stringField(Reflect.get(Object(manifest), 'scripts'), 'test')
    packages.push({ name, testScript, configText: configTextIn(dir) })
  }
  return packages
}

const [command, argument, ...rest] = process.argv.slice(2)
const insteadAt = rest.indexOf('--instead')
const instead = insteadAt === -1 ? undefined : rest[insteadAt + 1]

if (command === 'refuse-gate' && argument !== undefined && (insteadAt === -1 || instead !== undefined)) {
  const refusal = gateRefusal({ isAgent: isAgentRun(process.env), gate: argument, instead })
  if (refusal !== null) {
    process.stderr.write(`${refusal}\n`)
    process.exitCode = 1
  }
} else if (command === 'coverage') {
  const dirs = readFileSync(0, 'utf8').split('\n').map((line) => line.trim()).filter((line) => line !== '')
  const gaps = coverageGaps(workspacePackages(dirs))
  if (gaps.length > 0) {
    process.stderr.write(
      `[@systemfsoftware/vitest-config] These packages run vitest without this package's defineConfig:\n`,
    )
    for (const name of gaps) process.stderr.write(`- ${name}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write("Every package that runs vitest uses this package's defineConfig.\n")
  }
} else {
  process.stderr.write(`${usage}\n`)
  process.exitCode = 2
}
