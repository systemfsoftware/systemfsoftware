import { moduleCheck } from '@systemfsoftware/module-check/vite'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build } from 'tsdown'
import type { Plugin } from 'vite'
import { expect, it } from 'vitest'

const directoryOf = (fixture: string): string => fileURLToPath(new URL(`./fixtures/plugin/${fixture}`, import.meta.url))

const run = (fixture: string, [tool = '', ...args]: readonly string[]) => {
  const { status, stdout, stderr } = spawnSync(
    fileURLToPath(new URL(`../node_modules/.bin/${tool}`, import.meta.url)),
    args,
    {
      cwd: directoryOf(fixture),
      encoding: 'utf8',
      env: { PATH: process.env['PATH'], NO_COLOR: '1' },
    },
  )
  return { status, output: `${stdout}${stderr}` }
}

const HOSTS: readonly (readonly string[])[] = [
  ['vite', 'build'],
  ['vitest', 'run'],
  ['vitest', 'run', 'src/total.check.ts'],
]

it.each(HOSTS.map((command) => [command.join(' '), command] as const))(
  'stops `%s` with each change to make, and lets a good package through',
  (_name, command) => {
    const refused = run('refused', command)
    expect(refused.output).toContain(
      'src/line.types.ts:1:1 [single-reader-shape] found: only `src/total.ts` reads this file',
    )
    expect(refused.output).toContain('src/two.ts:2:14 [unrelated-exports] found: 2 groups of exports')
    expect(refused.status).not.toBe(0)
    const accepted = run('accepted', command)
    expect(accepted.output).not.toContain('found:')
    expect(accepted.status).toBe(0)
  },
)

it('stops a tsdown build of the package it is given, and lets a good one through', async () => {
  const buildOf = (fixture: string) => {
    const rootDir = directoryOf(fixture)
    return build({
      config: false,
      cwd: rootDir,
      entry: ['src/total.ts'],
      outDir: 'node_modules/.cache/tsdown',
      dts: false,
      logLevel: 'silent',
      plugins: [moduleCheck({ rootDir }) satisfies Plugin],
    })
  }
  await expect(buildOf('refused')).rejects.toThrow('move its declarations into `src/total.ts` without `export`')
  await expect(buildOf('accepted')).resolves.toBeDefined()
})
