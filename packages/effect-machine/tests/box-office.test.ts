import { describe, it } from '@systemfsoftware/vitest'
import { verdict } from '../examples/box-office/audit.ts'
import { MOMENTS, play } from '../examples/box-office/moments.ts'

const enough = { orders: 200, faults: [] }

const LONGEST_PLAY = 150_000

describe('A box office built with care', () => {
  it.live.each(MOMENTS)('Should_KeepMoneyAndTicketsRight_When $name', function*(moment, { expect }) {
    const { name, reached, records } = yield* play({ build: 'careful', moment })
    yield* expect(verdict({ records: [records], coverage: { ...enough, moments: [{ name, reached }] } }))
      .toEqual({ answer: 'HOLDS' })
  }, LONGEST_PLAY)
})
