// PLANT: never merged. Passes only on Node 26, so the node 22 and node 24 line jobs must fail and hold the gate.
import { expect, it } from 'vitest'

it('runs on the suite line only', () => {
  expect(process.versions.node.split('.')[0]).toBe('26')
})
