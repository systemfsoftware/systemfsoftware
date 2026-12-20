import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

// The workspace is written to a temporary directory, so its manifests never sit in this workspace as packages.
const workspace = `${realpathSync(mkdtempSync(join(tmpdir(), 'define-config-')))}/`
writeFileSync(`${workspace}pnpm-workspace.yaml`, 'packages: []\n')
for (
  const [dir, name] of [['exempt', '@systemfsoftware/oxlint-plugin-effect-platform'], ['guarded', 'guarded-fixture']]
) {
  mkdirSync(`${workspace}${dir}`)
  writeFileSync(`${workspace}${dir}/package.json`, JSON.stringify({ name, private: true }))
}
const entry = pathToFileURL(fileURLToPath(new URL('../lib/base.js', import.meta.url))).href

// The config is evaluated in the package directory, as turbo and pnpm run it, in a Node process of its own.
const defineConfigIn = (pkg: string): string =>
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { defineConfig } = await import(${
        JSON.stringify(entry)
      }); const c = await defineConfig({ test: {} }); console.log(JSON.stringify({ setupFiles: c.test.setupFiles, provide: c.test.provide }))`,
    ],
    { cwd: `${workspace}${pkg}`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )

it('reads the package name and the workspace root from disk for an exempt package', () => {
  expect(JSON.parse(defineConfigIn('exempt'))).toEqual({
    setupFiles: [],
    provide: {
      '@systemfsoftware/vitest:package': '@systemfsoftware/oxlint-plugin-effect-platform',
      '@systemfsoftware/vitest:workspace-root': workspace.replace(/\/$/u, ''),
    },
  })
})

it('refuses a guarded package that has no fork linked', () => {
  expect(() => defineConfigIn('guarded')).toThrow(/guarded-fixture has no "@systemfsoftware\/vitest" linked/u)
})

// The run's markers are set on the child alone: this suite's own process keeps whatever started it.
const outputIn = (env: Readonly<Record<string, string>>, test: string): unknown =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { defineConfig } = await import(${
          JSON.stringify(entry)
        }); const c = await defineConfig({ test: ${test} }); console.log(JSON.stringify({ silent: c.test.silent ?? null, reporters: c.test.reporters ?? null, sinceLastRun: c.test.sinceLastRun ?? null }))`,
      ],
      {
        cwd: `${workspace}exempt`,
        encoding: 'utf8',
        env: { PATH: process.env['PATH'] ?? '', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    ),
  )

it("prints only a failing test's console output on an agent run", () => {
  expect(outputIn({ AGENT: '1' }, '{}')).toMatchObject({ silent: 'passed-only', reporters: null })
})

it('reruns only the tests whose loaded files changed since their last run on an agent run', () => {
  expect(outputIn({ AGENT: '1' }, '{}')).toMatchObject({ sinceLastRun: true })
})

it('runs every test on a CI or local run', () => {
  expect(outputIn({ CI: 'true' }, '{}')).toMatchObject({ sinceLastRun: null })
  expect(outputIn({}, '{}')).toMatchObject({ sinceLastRun: null })
})

it('keeps a sinceLastRun the config sets itself', () => {
  expect(outputIn({ AGENT: '1' }, '{ sinceLastRun: false }')).toMatchObject({ sinceLastRun: false })
})

it('adds the failures-only reporter and the annotations on a CI run', () => {
  expect(outputIn({ CI: 'true' }, '{}')).toMatchObject({
    silent: 'passed-only',
    reporters: ['agent', 'github-actions'],
  })
})

it('sets the output on the root block of a config that declares projects', () => {
  expect(outputIn({ CI: 'true' }, '{ projects: [{ test: { name: "unit" } }] }')).toMatchObject({
    silent: 'passed-only',
    reporters: ['agent', 'github-actions'],
  })
})

it("leaves a local run's output alone", () => {
  expect(outputIn({}, '{}')).toMatchObject({ silent: null, reporters: null })
})

it('keeps the output a config sets itself', () => {
  expect(outputIn({ CI: 'true' }, '{ silent: false, reporters: ["dot"] }')).toMatchObject({
    silent: false,
    reporters: ['dot'],
  })
})
