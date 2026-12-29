import { expect, it } from 'vitest'

import { lintDiagnostics } from './__fixtures__/oxlint-diagnostics.js'

it('refuses the getBuiltinModule hash line once with the Digest replacement', async () => {
  const diagnostics = await lintDiagnostics('recommended.config.ts', 'src/node-crypto.ts')
  const reports = diagnostics
    .filter((diagnostic) => diagnostic.code.includes('(no-direct-node)'))
    .map(({ severity, message }) => ({ severity, message }))
  expect(reports).toEqual([{
    severity: 'error',
    message: expect.stringContaining('effect/crypto/Digest'),
  }])
  const total = diagnostics.filter((diagnostic) => diagnostic.severity === 'error')
  expect(total).toHaveLength(1)
}, 60_000)
