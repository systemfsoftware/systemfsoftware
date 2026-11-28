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
