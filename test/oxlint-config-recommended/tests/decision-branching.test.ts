import { expect, it } from 'vitest'

import { lintDiagnostics } from './__fixtures__/oxlint-diagnostics.js'

it('passes every recommended-preset rule on a decision that branches with if, else if and else', async () => {
  expect(await lintDiagnostics('recommended.config.ts', 'src/route-order.workflow.ts')).toEqual([])
}, 60_000)
