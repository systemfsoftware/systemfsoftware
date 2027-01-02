import { Check } from '@systemfsoftware/effect-machine'
import type * as Effect from 'effect/Effect'
import type * as Schema from 'effect/Schema'
import { describe, expect, test } from 'tstyche'
import { customer, people } from '../src/__tests__/people.js'
import { Priced } from './samples/Order.fixture.js'

declare const draw: <S extends Schema.Constraint>(schema: S) => Effect.Effect<ReadonlyArray<S['Type']>>

describe('Check', () => {
  test('a rule sees the commands, events, refusals and states of the domain', () => {
    const checked = Check.run({
      domain: people,
      draw,
      always: {
        Typed: ({ after, command, events, heard, refusal, sends }) => {
          expect(sends[0]?.command._tag).type.toBe<typeof command._tag | undefined>()
          expect(heard(Priced)?.each).type.toBe<number | undefined>()
          expect(command._tag).type.toBe<'Register' | 'ChangeName' | 'Enroll' | 'Rename' | 'Claim' | 'Release'>()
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
    const checked = Check.run({ domain: people, draw })
    expect(checked).type.toBe<Effect.Effect<Check.Report, Check.Broken | Check.NeverHappened>>()
  })
})
