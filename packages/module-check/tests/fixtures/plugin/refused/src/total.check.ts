import { expect, it } from 'vitest'
import { totalOf } from './total.js'

it('adds the lines', () => {
  expect(totalOf([{ pence: 2 }, { pence: 3 }])).toBe(5)
})
