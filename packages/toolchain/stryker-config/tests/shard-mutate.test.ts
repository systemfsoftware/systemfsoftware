import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

// The package is assembled in a temporary directory, so its manifest never sits in the workspace as a package.
const fixture = `${realpathSync(mkdtempSync(join(tmpdir(), 'shard-mutate-')))}/`
cpSync(fileURLToPath(new URL('__fixtures__/sharded/src', import.meta.url)), `${fixture}src`, { recursive: true })
writeFileSync(`${fixture}package.json`, JSON.stringify({ name: 'sharded-fixture', private: true }))
const entry = pathToFileURL(fileURLToPath(new URL('../lib/base.js', import.meta.url))).href

// Each shard loads the shipped entry in its own Node process, as Stryker does, so the module-level
// shard cache and the working-directory read of package.json behave as they do in a real run.
const mutateOf = (shard: string): readonly string[] =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { sharedConfig } = await import(${
          JSON.stringify(entry)
        }); console.log(JSON.stringify(sharedConfig.mutate))`,
      ],
      { cwd: fixture, env: { ...process.env, STRYKER_SHARD: shard }, encoding: 'utf8' },
    ),
  )

const workflowFiles = readdirSync(`${fixture}src`).filter((file) => file.endsWith('.workflow.ts')).map((file) =>
  `src/${file}`
)

it('gives every workflow file to exactly one shard', () => {
  const count = 3
  const owned = Array.from({ length: count }, (_, index) => {
    const excluded = new Set(mutateOf(`${index + 1}/${count}`).filter((p) => p.startsWith('!')).map((p) => p.slice(1)))
    return workflowFiles.filter((file) => !excluded.has(file))
  })
  expect(owned.flat().toSorted()).toEqual(workflowFiles.toSorted())
})

it('refuses a shard outside its count', () => {
  expect(() => mutateOf('4/3')).toThrow(/STRYKER_SHARD must be <index>\/<count>/u)
})
