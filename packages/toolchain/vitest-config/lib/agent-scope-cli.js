#!/usr/bin/env node
/**
 * The agent-scope command. `refuse-gate <name>` stops an agent from running a whole-repository gate
 * outside CI; `coverage` names each package whose test script runs vitest without this package's
 * `defineConfig`. Every decision is made by `agent-scope.js`; this file only reads and reports.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { coverageGaps, gateRefusal, isAgentRun } from './agent-scope.js'

const usage = 'usage: agent-scope refuse-gate <name> | agent-scope coverage'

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
 * Every workspace package, as the coverage check reads it.
 *
 * @returns {ReadonlyArray<import('./agent-scope.js').WorkspacePackage>}
 */
const workspacePackages = () => {
  const listing = JSON.parse(
    execFileSync('pnpm', ['ls', '-r', '--json', '--depth', '-1'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  )
  if (!Array.isArray(listing)) return []
  /** @type {Array<import('./agent-scope.js').WorkspacePackage>} */
  const packages = []
  for (const entry of listing) {
    const dir = stringField(entry, 'path')
    const name = stringField(entry, 'name')
    if (dir === undefined || name === undefined) continue
    let testScript
    try {
      const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
      testScript = stringField(Reflect.get(Object(manifest), 'scripts'), 'test')
    } catch {
      testScript = undefined
    }
    packages.push({ name, testScript, configText: configTextIn(dir) })
  }
  return packages
}

const [command, argument] = process.argv.slice(2)

if (command === 'refuse-gate' && argument !== undefined) {
  const refusal = gateRefusal({ isAgent: isAgentRun(process.env), gate: argument })
  if (refusal !== null) {
    process.stderr.write(`${refusal}\n`)
    process.exitCode = 1
  }
} else if (command === 'coverage') {
  const gaps = coverageGaps(workspacePackages())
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
