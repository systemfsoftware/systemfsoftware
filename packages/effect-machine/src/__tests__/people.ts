import { Domain, Lifecycle, Together } from '@systemfsoftware/effect-machine'
import * as Predicate from 'effect/Predicate'
import * as People from './people.schema.js'

const Unknown = Lifecycle.state(People.Unknown)
const Registered = Lifecycle.state(People.Registered)
const Free = Lifecycle.state(People.Free)
const Held = Lifecycle.state(People.Held)

export const customer = Lifecycle.make({
  name: 'Customer',
  states: [Unknown, Registered],
  moves: { Unknown: { Enroll: [Registered] }, Registered: { Rename: [Registered] } },
  initial: Unknown,
  key: ({ customerId }) => customerId,
  commands: [People.Enroll, People.Rename],
  events: [People.WasEnrolled, People.WasRenamed],
  errors: { Enroll: [People.AlreadyRegistered], Rename: [People.NotRegistered] },
}).cells({
  Unknown: {
    Enroll: (_, { username }) => Registered.enter({ username }, [People.WasEnrolled.make({ username })]),
    Rename: () => People.NotRegistered.make({}),
  },
  Registered: {
    Enroll: () => People.AlreadyRegistered.make({}),
    Rename: (_, { to }) => Registered.enter({ username: to }, [People.WasRenamed.make({ to })]),
  },
})

export const username = Lifecycle.make({
  name: 'Username',
  states: [Free, Held],
  moves: { Free: { Claim: [Held] }, Held: { Release: [Free] } },
  initial: Free,
  key: ({ username }) => username,
  commands: [People.Claim, People.Release],
  events: [People.WasClaimed, People.WasReleased],
  errors: { Claim: [People.NameTaken] },
}).cells({
  Free: {
    Claim: (_, { customerId }) => Held.enter({ by: customerId }, [People.WasClaimed.make({ by: customerId })]),
    Release: () => Lifecycle.stay(),
  },
  Held: {
    Claim: () => People.NameTaken.make({}),
    Release: () => Free.enter({}, [People.WasReleased.make({})]),
  },
})

export const registration = Together.make({
  name: 'Registration',
  command: People.Register,
  of: { customer, name: username },
  always: {
    TheNameGoesToWhoRegistered: ({ after, command }) =>
      Predicate.isTagged(after.name, 'Held') && after.name.by === command.customerId,
  },
}).sends(({ customerId, username: wanted }) => ({
  customer: People.Enroll.make({ customerId, username: wanted }),
  name: People.Claim.make({ customerId, username: wanted }),
}))

const renaming = Together.make({
  name: 'Renaming',
  command: People.ChangeName,
  of: { customer, old: username, next: username },
}).sends(({ customerId, from, to }) => ({
  customer: People.Rename.make({ customerId, to }),
  old: People.Release.make({ username: from }),
  next: People.Claim.make({ username: to, customerId }),
}))

const publishAll = {
  WasEnrolled: Domain.publish,
  WasRenamed: Domain.publish,
  WasClaimed: Domain.publish,
  WasReleased: Domain.publish,
}

export const people = Domain.make({
  name: 'People',
  asks: [People.Register, People.ChangeName],
  parts: [customer, username, registration, renaming],
}).when(() => publishAll)
