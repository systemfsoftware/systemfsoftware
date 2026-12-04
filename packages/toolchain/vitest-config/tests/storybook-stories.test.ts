import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

const workspace = `${realpathSync(mkdtempSync(join(tmpdir(), 'storybook-stories-')))}/`
writeFileSync(`${workspace}pnpm-workspace.yaml`, 'packages: []\n')
const fork = `${workspace}app/node_modules/@systemfsoftware/vitest`
mkdirSync(fork, { recursive: true })
writeFileSync(`${workspace}app/package.json`, JSON.stringify({ name: 'stories-fixture', private: true }))
writeFileSync(
  `${fork}/package.json`,
  JSON.stringify({
    name: '@systemfsoftware/vitest',
    exports: { './guard': { default: './guard.mjs' }, './property-defaults': { default: './property-defaults.mjs' } },
  }),
)
writeFileSync(`${fork}/guard.mjs`, '')
writeFileSync(`${fork}/property-defaults.mjs`, '')
const guard = realpathSync(`${fork}/guard.mjs`)
const entry = pathToFileURL(fileURLToPath(new URL('../lib/base.js', import.meta.url))).href

const storybookTest = "Promise.resolve([{ name: 'vite-plugin-storybook-test' }, { name: 'storybook:other' }])"

const guardedBlocksOf = (config: string): Record<string, boolean> =>
  JSON.parse(execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { defineConfig } = await import(${JSON.stringify(entry)});
       const c = await defineConfig(${config});
       const blocks = c.test.projects ?? [c];
       console.log(JSON.stringify(Object.fromEntries(blocks.map((b) => [b.test.name ?? 'root', b.test.setupFiles.includes(${
        JSON.stringify(guard)
      })]))))`,
    ],
    { cwd: `${workspace}app`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ))

it('leaves the guard off a project whose stories Storybook registers, and keeps it on the rest', () => {
  expect(guardedBlocksOf(`{ test: { projects: [
    { plugins: [${storybookTest}], test: { name: 'stories' } },
    { plugins: [[{ name: 'react' }]], test: { name: 'unit' } },
  ] } }`)).toEqual({ stories: false, unit: true })
})

it('leaves the guard off a config with no projects whose stories Storybook registers', () => {
  expect(guardedBlocksOf(`{ plugins: [${storybookTest}], test: {} }`)).toEqual({ root: false })
})

it('keeps the guard on a config with no projects and no Storybook plugin', () => {
  expect(guardedBlocksOf(`{ plugins: [{ name: 'react' }], test: {} }`)).toEqual({ root: true })
})

it('leaves the guard off a project that extends a root whose stories Storybook registers', () => {
  expect(guardedBlocksOf(`{ plugins: [${storybookTest}], test: { projects: [
    { extends: true, test: { name: 'stories' } },
    { test: { name: 'unit' } },
  ] } }`)).toEqual({ stories: false, unit: true })
})
