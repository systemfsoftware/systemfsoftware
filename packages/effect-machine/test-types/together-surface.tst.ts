import { Domain, Lifecycle, Together } from '@systemfsoftware/effect-machine'
import type * as Result from 'effect/Result'
import { describe, expect, test } from 'tstyche'
import { customer, username } from '../src/__tests__/people.js'
import * as People from '../src/__tests__/people.schema.js'

const registration = Together.make({ name: 'Registration', command: People.Register, of: { customer, name: username } })

const enroll = People.Enroll.make({ customerId: 'ann', username: 'sunny' })
const claim = People.Claim.make({ customerId: 'ann', username: 'sunny' })

describe('Together', () => {
  test('every record gets its command', () => {
    expect(registration.sends).type.toBeCallableWith(() => ({ customer: enroll, name: claim }))
    expect(registration.sends).type.not.toBeCallableWith(() => ({ customer: enroll }))
  })

  test('a record takes only its own commands', () => {
    expect(registration.sends).type.not.toBeCallableWith(() => ({ customer: claim, name: claim }))
  })

  test('a command for a record that is not decided over is refused', () => {
    expect(registration.sends).type.not.toBeCallableWith(() => ({ customer: enroll, name: claim, other: claim }))
  })

  test('the refusals are those of the commands that are sent', () => {
    const made = registration.sends(() => ({ customer: enroll, name: claim }))
    type Refused = ReturnType<typeof made.decide> extends Result.Result<object, infer Refusal> ? Refusal : never
    expect<Refused>().type.toBe<
      typeof People.AlreadyRegistered.Type | typeof People.NameTaken.Type | Lifecycle.IllegalState
    >()
  })

  test('a domain holds every lifecycle that is decided over', () => {
    const made = registration.sends(() => ({ customer: enroll, name: claim }))
    const asks = [People.Register] as const
    expect(Domain.make).type.toBeCallableWith({ name: 'People', asks, parts: [customer, username, made] })
    expect(Domain.make).type.not.toBeCallableWith({ name: 'People', asks, parts: [customer, made] })
    const inner = Domain.make({
      name: 'Inner',
      asks: [People.Enroll, People.Rename, People.Claim, People.Release],
      parts: [customer, username],
    }).when(() => ({
      WasEnrolled: Domain.publish,
      WasRenamed: Domain.publish,
      WasClaimed: Domain.publish,
      WasReleased: Domain.publish,
    }))
    expect(Domain.make).type.not.toBeCallableWith({ name: 'Outer', asks, parts: [inner, made] })
  })
})
