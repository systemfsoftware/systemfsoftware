import {
  type CheckpointRefused,
  type IdempotencyKey,
  Machine,
  type RevisionConflict,
  type Store,
  type StoreUnavailable,
} from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import type * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Stream from 'effect/Stream'
import { describe, expect, it } from 'tstyche'
import {
  type Answer,
  Cancelled,
  Charge,
  charge,
  type Charging,
  charging,
  Deadline,
  Declined,
  type Late,
  LookUp,
  Orders,
  Owed,
  type Paid,
  payment,
  Payments,
  settle,
  Unlisted,
  type Unpaid,
  unpaid,
} from './__fixtures__/payment.js'

declare const answer: typeof Answer.Type
declare const key: IdempotencyKey
declare const payments: typeof Payments.Service

describe('Machine.run', () => {
  it('Should_NameEveryOutcomeErrorAndService_When_TheMachineIsComplete', () => {
    const run = Machine.run({ ...payment, decide: (_state, fact) => settle(fact) })
    expect(run).type.toBe<
      Effect.Effect<
        typeof Paid.Type | typeof Unpaid.Type,
        RevisionConflict | StoreUnavailable | CheckpointRefused,
        Store | Machine.Performs<'Charge'>
      >
    >()
  })

  it('Should_HandDecideOnlyWhatPortsAndEventsCanSend_When_TheMachineIsComplete', () => {
    const run = Machine.run({
      ...payment,
      events: Stream.succeed(Cancelled.make({})),
      decide: (state, fact, now) => {
        expect(state).type.toBe<typeof Charging.Type>()
        expect(fact).type.toBe<typeof Answer.Type | typeof Late.Type | typeof Cancelled.Type>()
        expect(now).type.toBe<number>()
        return unpaid
      },
    })
    expect<Effect.Success<typeof run>>().type.toBe<typeof Paid.Type | typeof Unpaid.Type>()
  })

  it('Should_NotCompile_When_AFactIsLeftOut', () => {
    expect(Machine.run).type.not.toBeCallableWith({
      ...payment,
      decide: (_state: typeof Charging.Type, fact: typeof Answer.Type) => settle(fact),
    })
    const unfinished = Match.value(answer).pipe(Match.tag('Charged', () => unpaid))
    expect(Match.exhaustive).type.not.toBeCallableWith(unfinished)
  })

  it('Should_NotCompile_When_AStepAsksForAPortTheMachineDoesNotList', () => {
    expect(Machine.run).type.not.toBeCallableWith({
      ...payment,
      decide: () => Machine.next({ state: charging, commands: [Unlisted.make({ at: 1 })] }),
    })
  })

  it('Should_NotCompile_When_AStepWaitsForNothing', () => {
    expect(Machine.next).type.not.toBeCallableWith({ state: charging, commands: [] })
    expect(Machine.next).type.toBeCallableWith({ state: charging, commands: [charge] })
  })

  it('Should_NotCompile_When_DecideFinishesWithAnUndeclaredOutcome', () => {
    expect(Machine.run).type.not.toBeCallableWith({ ...payment, decide: () => Machine.done(charging) })
  })

  it('Should_NotCompile_When_DecideReturnsAnEffect', () => {
    expect(Machine.run).type.not.toBeCallableWith({ ...payment, decide: () => Effect.succeed(unpaid) })
  })
})

describe('ports', () => {
  it('Should_NotCompile_When_AFailureIsNotAFact', () => {
    expect(Charge.writeLayer).type.not.toBeCallableWith(() => Effect.fail('offline'))
    expect(Charge.writeLayer).type.toBeCallableWith(() => Effect.succeed(Declined.make({})))
  })

  it('Should_NotCompile_When_AKeyIsMadeByHand', () => {
    expect<string>().type.not.toBeAssignableTo<IdempotencyKey>()
    expect<IdempotencyKey>().type.toBeAssignableTo<string>()
  })
})

/** Ways round the machine that used to compile. The lint plugin's tests hold the ones a type cannot refuse. */
describe('escapes the compiler refuses', () => {
  it('Should_NotCompile_When_AReadUsesAServiceThatCanCharge', () => {
    const charges = () =>
      Effect.flatMap(
        Payments,
        (service) => Effect.as(service.charge('order-7', key), Owed.make({ cents: 0 })),
      )
    const looks = () => Effect.flatMap(Orders, (service) => service.owed('order-7'))
    expect(LookUp.readLayer).type.not.toBeCallableWith(charges)
    expect(LookUp.readLayer(looks)).type.toBe<Layer.Layer<Machine.Performs<'LookUp'>, never, Orders>>()
  })

  it('Should_NotCompile_When_ATimerDecides', () => {
    expect(Deadline.make).type.not.toBeCallableWith({ at: 1, to: () => unpaid })
    expect(Machine.timer).type.not.toBeCallableWith('Deadline', { to: () => unpaid })
    expect(Deadline).type.not.toHaveProperty('writeLayer')
  })

  it('Should_NotCompile_When_AWriteDecides', () => {
    expect(Charge.make).type.not.toBeCallableWith({ order: 'order-7', onDone: () => unpaid })
    expect(Charge.writeLayer).type.not.toBeCallableWith(() => Effect.succeed(unpaid))
  })

  it('Should_NotCompile_When_AMachineIsDescribedButNeverDecides', () => {
    expect<typeof Machine>().type.not.toHaveProperty('define')
    expect(Machine.run).type.not.toBeCallableWith(payment)
  })

  it('Should_NotCompile_When_AWriteIsMadeOutsideTheMachine', () => {
    expect(Charge).type.not.toHaveProperty('perform')
    expect(charge).type.not.toHaveProperty('pipe')
    expect(payments.charge).type.not.toBeCallableWith('order-7', 'my-own-key')
  })
})
