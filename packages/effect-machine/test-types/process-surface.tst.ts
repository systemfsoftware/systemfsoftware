import { Process } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import { describe, expect, it } from 'tstyche'

import {
  asked,
  emitting,
  free,
  type InvalidOrder,
  NeverDeclared,
  type NoPrice,
  type Offline,
  order,
  type OrderPlaced,
  placeAndShip,
  placed,
  placeOrder,
  Priced,
  type Prices,
  pricesTheCommand,
  pricesWithoutAsking,
  pricesWithoutLooking,
  ship,
  skipsValidation,
  steps,
  type TooCheap,
  Undeclared,
  type Validated,
  type WasShipped,
  whole,
} from './samples/Order.fixture.js'

type Run<P extends { readonly run: (...args: never) => object }> = ReturnType<P['run']>

describe('Process', () => {
  it('Should_Accept_When_EveryStageHasItsStep', () => {
    expect(order.steps).type.toBeCallableWith(whole)
  })

  it('Should_Refuse_When_StageIsSkipped', () => {
    expect(order.steps).type.not.toBeCallableWith(skipsValidation)
  })

  it('Should_Refuse_When_StepTakesAnEarlierStage', () => {
    const taggedLikeTheCommand = ({ _tag }: { readonly _tag: 'PlaceOrder' }, { each }: { readonly each: number }) =>
      Result.succeed({ quantity: _tag.length, total: each })
    expect(order.steps).type.not.toBeCallableWith(pricesTheCommand)
    expect(order.steps).type.not.toBeCallableWith({ ...whole, Priced: taggedLikeTheCommand })
  })

  it('Should_Refuse_When_StageIsWrittenByHand', () => {
    expect(whole.Priced).type.not.toBeCallableWith({ _tag: 'Validated', quantity: 1 }, { each: 1 })
    expect<{ readonly _tag: 'Validated'; readonly quantity: number }>().type.not.toBeAssignableTo<
      Process.Of<typeof Validated>
    >()
  })

  it('Should_Refuse_When_StepReachesOutside', () => {
    const asks = () => Effect.succeed({ quantity: 1 })
    expect(order.steps).type.not.toBeCallableWith({ ...whole, Validated: asks })
  })

  it('Should_Refuse_When_StepAnswersWithAnUndeclaredError', () => {
    const undeclared = () => Result.fail(Undeclared.make({}))
    expect(order.steps).type.not.toBeCallableWith({ ...whole, Validated: undeclared })
  })

  it('Should_Refuse_When_StepIgnoresTheFactsItsStageNeeds', () => {
    expect(order.steps(pricesWithoutAsking)).type.toRaiseError(
      'Priced.each is a fact its step never takes; take it or stop needing it',
    )
    expect(order.steps(pricesWithoutLooking)).type.toRaiseError(
      'Priced.each is a fact its step never takes; take it or stop needing it',
    )
  })

  it('Should_Refuse_When_DeclaredEventNeverHappens', () => {
    expect(steps.emits(() => [])).type.toRaiseError(
      'OrderPlaced is a declared event that never happens; emit it or remove it',
    )
  })

  it('Should_Refuse_When_EventIsUndeclared', () => {
    expect(steps.emits).type.toBeCallableWith(placed)
    expect(steps.emits).type.not.toBeCallableWith(() => [NeverDeclared.make({})])
  })

  it('Should_Refuse_When_NeededFactIsNotGathered', () => {
    expect(emitting.gather).type.toBeCallableWith(asked)
    expect(emitting.gather).type.not.toBeCallableWith({})
  })

  it('Should_Refuse_When_FactIsGatheredForAStageThatNeedsNone', () => {
    expect(emitting.gather({ ...asked, Validated: () => Effect.succeed({}) })).type.toRaiseError(
      'Validated needs no facts; stop gathering them',
    )
  })

  it('Should_Refuse_When_DeclaredErrorIsNeverReturned', () => {
    expect(emitting.gather(free)).type.toRaiseError(
      'NoPrice is a declared error that no step or gathering answers with; return it or remove it',
    )
  })

  it('Should_NameEveryFailureAndService_When_ProcessRuns', () => {
    expect<Run<typeof placeOrder>>().type.toBe<
      Effect.Effect<
        Process.Done<Process.Of<typeof Priced>, OrderPlaced>,
        InvalidOrder | NoPrice | Offline | Process.IllegalStage,
        Prices
      >
    >()
  })

  it('Should_BeAProcess_When_TwoAreJoined', () => {
    expect<Run<typeof placeAndShip>>().type.toBeAssignableTo<
      Effect.Effect<
        Process.Done<object, OrderPlaced | WasShipped>,
        InvalidOrder | NoPrice | Offline | TooCheap | Process.IllegalStage,
        Prices
      >
    >()
  })

  it('Should_Refuse_When_NextProcessStartsFromSomethingElse', () => {
    expect(placeOrder.andThen).type.toBeCallableWith(ship)
    expect(placeOrder.andThen).type.not.toBeCallableWith(placeOrder)
  })

  it('Should_Refuse_When_ProcessHasNoStage', () => {
    const shape = { name: 'Empty', command: Priced.schema, events: [], errors: [] } as const
    expect(Process.make).type.toBeCallableWith({ ...shape, stages: [Priced] })
    expect(Process.make).type.not.toBeCallableWith({ ...shape, stages: [] })
  })
})
