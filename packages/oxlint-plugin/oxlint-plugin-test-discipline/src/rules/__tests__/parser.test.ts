import { describe, expect, it } from 'vitest'

import { parseSource } from '../parser.js'

describe('parseSource', () => {
  it('throws the original cause and the install fix when the parser cannot start', () => {
    const cause = new Error('parseSyncBinding is not a function')
    let thrown: unknown
    try {
      parseSource('src/widget.ts', 'export const widget = 1\n', () => {
        throw cause
      })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(Error)
    const failure = thrown as Error
    expect(failure.cause).toBe(cause)
    expect(failure.message).toBe(
      'oxc-parser could not start: parseSyncBinding is not a function. ' +
        'Fix: install @effect/tsgo ^0.70.0 and oxlint ~1.93.0, ' +
        "the versions this package's peer dependencies and preset are released with, then run the install again.",
    )
  })
})
