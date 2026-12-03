import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

// The workspace is written to a temporary directory, so its manifests never sit in this workspace as packages.
const workspace = `${realpathSync(mkdtempSync(join(tmpdir(), 'agent-scope-')))}/`
writeFileSync(`${workspace}pnpm-workspace.yaml`, 'packages: []\n')
mkdirSync(`${workspace}pkg`)
writeFileSync(
  `${workspace}pkg/package.json`,
  JSON.stringify({ name: '@systemfsoftware/oxlint-plugin-effect-platform', private: true }),
)
const entry = pathToFileURL(fileURLToPath(new URL('../lib/base.js', import.meta.url))).href

// The config is evaluated in the package directory, as turbo and pnpm run it, in a Node process of its own.
const defineConfigIn = (config: string): string =>
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { defineConfig } = await import(${
        JSON.stringify(entry)
      }); const c = await defineConfig(${config}); console.log(JSON.stringify(c.test))`,
    ],
    { cwd: `${workspace}pkg`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )

it('keeps a config globalSetup entry after the agent-scope guard', () => {
  const test = JSON.parse(defineConfigIn("{ test: { globalSetup: 'own-setup.js' } }"))
  expect(test.globalSetup[0]).toMatch(/agent-scope-global-setup\.js$/u)
  expect(test.globalSetup.slice(1)).toEqual(['own-setup.js'])
})

it('adds the ci-only guard and strips tier from an inline project that extends the root', () => {
  const test = JSON.parse(defineConfigIn(`{
    test: {
      tier: 'unit',
      globalSetup: ['own-setup.js'],
      projects: [{ extends: true, test: { name: 'unit', tier: 'ci-only', globalSetup: 'project-own.js' } }],
    },
  }`))
  expect(test.globalSetup).toEqual(['own-setup.js'])
  expect(test.projects[0].test.globalSetup[0]).toMatch(/agent-scope-ci-only-global-setup\.js$/u)
  expect(test.projects[0].test.globalSetup.slice(1)).toEqual(['project-own.js'])
  expect(test).not.toHaveProperty('tier')
  expect(test.projects[0].test).not.toHaveProperty('tier')
})

it('refuses a tier it does not know instead of guessing one', () => {
  expect(() => defineConfigIn("{ test: { tier: 'thorough' } }")).toThrow(/tier/u)
})
