import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

const fixture = fileURLToPath(new URL('__fixtures__/sharded/', import.meta.url))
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
