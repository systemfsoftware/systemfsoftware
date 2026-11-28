import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

const workspace = fileURLToPath(new URL('__fixtures__/workspace/', import.meta.url))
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
