// PLANT: never merged. Proves the Node line jobs run each line's tests on that line's Node and hold the gate.
import { expect, it } from '@systemfsoftware/vitest'

it('runs on the suite line only', () => {
  expect(process.versions.node.split('.')[0]).toBe('26')
})
