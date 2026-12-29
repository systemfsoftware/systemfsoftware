import { expect, it } from 'vitest'

import { runOxlint } from './__fixtures__/oxlint-diagnostics.js'

it('refuses work outside a port in a program that is not under src', async () => {
  const { stdout } = await runOxlint({
    fixture: 'outside-src-fixture/',
    config: 'recommended.config.ts',
    format: 'unix',
    path: 'bin',
  })
  expect(stdout.match(/Effect\.\w+ is forbidden/g)).toEqual([
    'Effect.runPromise is forbidden',
    'Effect.sleep is forbidden',
  ])
}, 60_000)
