import { Check } from '@systemfsoftware/effect-machine'
import type * as Effect from 'effect/Effect'
import type * as Schema from 'effect/Schema'
import { describe, expect, test } from 'tstyche'
import { customer, people } from '../src/__tests__/people.js'
import * as People from '../src/__tests__/people.schema.js'
import * as Till from '../src/__tests__/till.schema.js'

declare const draw: <S extends Schema.Constraint>(schema: S) => Effect.Effect<ReadonlyArray<S['Type']>>

describe('Check', () => {
  test('people ask only commands of the domain', () => {
    expect(Check.run).type.toBeCallableWith({ domain: people, draw, asks: [People.Register] })
    expect(Check.run).type.not.toBeCallableWith({ domain: people, draw, asks: [Till.OpenTill] })
    expect(Check.run).type.not.toBeCallableWith({ domain: people, draw, asks: [] })
  })

  test('a rule sees the commands, events, refusals and states of the domain', () => {
    const checked = Check.run({
      domain: people,
      draw,
      asks: [People.Register],
      always: {
        Typed: ({ after, command, events, refusal }) => {
          expect(command).type.toBe<(typeof people.commands)[number]['Type']>()
          expect(events[0]?._tag).type.toBe<'WasEnrolled' | 'WasRenamed' | 'WasClaimed' | 'WasReleased' | undefined>()
          expect(refusal?._tag).type.toBe<
            'AlreadyRegistered' | 'NotRegistered' | 'NameTaken' | undefined
          >()
          expect(after.get(customer, 'ann')._tag).type.toBe<'Unknown' | 'Registered'>()
          return true
        },
      },
    })
    expect(checked).type.toBeAssignableTo<Effect.Effect<Check.Report, object>>()
  })

  test('a check fails with what broke or what never happened', () => {
    const checked = Check.run({ domain: people, draw, asks: [People.Register] })
    expect(checked).type.toBe<Effect.Effect<Check.Report, Check.Broken | Check.NeverHappened>>()
  })
})
