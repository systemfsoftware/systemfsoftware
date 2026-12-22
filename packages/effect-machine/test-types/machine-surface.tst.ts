import { Machine } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Stream from 'effect/Stream'
import { describe, expect, it } from 'tstyche'
import {
  Answer,
  Answered,
  Asked,
  askedStep,
  handlers,
  liveStore,
  looseMachine,
  outcomes,
  pausedStep,
  pollingMachine,
  SourceFailed,
  start,
  Store,
  unfinishedMachine,
} from './__fixtures__/polling.js'
import type { AnswerType, Outcomes, PollingInput, Signals } from './__fixtures__/polling.js'

const readStore = (state: typeof Asked.Type) => Store.use((store) => store.read(state.traceId))

const validWork = {
  run: readStore,
  answer: Answer,
  within: () => 1000,
  on: handlers,
}

const validRun = {
  input: { traceId: 'trace-1' },
  signals: Stream.empty,
  layer: liveStore,
}

type Top<A = unknown> = A
type Loose = ReturnType<typeof JSON.parse>
declare const looseLayer: Layer.Layer<Loose>
type LooseErrorLayer = Layer.Layer<Store, Loose, never>
type LooseRequirementLayer = Layer.Layer<Store, never, Loose>
type LooseErrorOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, LooseErrorLayer>
>[1]
type LooseRequirementOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, LooseRequirementLayer>
>[1]
type EmptyOptions = Parameters<typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, typeof Layer.empty>>[1]
type LooseLayerOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, typeof looseLayer>
>[1]
type LooseMachineOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Loose, never, typeof liveStore>
>[1]
declare const layerAny: Layer.Any

describe('the complete machine', () => {
  it('Should_Refuse_When_AStateIsLeftOut', () => {
    expect(Machine.make).type.not.toBeCallableWith({
      outcomes,
      start,
      states: { Asked: askedStep },
    })
    expect(Machine.make).type.toBeCallableWith({
      outcomes,
      start,
      states: { Asked: askedStep, Paused: pausedStep },
    })
  })

  it('Should_Refuse_When_AnOutcomeIsNotDeclared', () => {
    expect(Machine.make).type.not.toBeCallableWith({
      outcomes: [outcomes[0], outcomes[1]],
      start,
      states: { Asked: askedStep, Paused: pausedStep },
    })
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
  })

  it('Should_Refuse_When_ASourceFailureIsNotAnswered', () => {
    const { SourceFailed: omitted, ...withoutSourceFailure } = handlers
    void omitted
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, on: withoutSourceFailure })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_AnUndecodableAnswerIsNotAnswered', () => {
    const { Undecodable: omitted, ...withoutUndecodable } = handlers
    void omitted
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, on: withoutUndecodable })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_AStateDeadlineIsNotAnswered', () => {
    const { TimedOut: omitted, ...withoutTimedOut } = handlers
    void omitted
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, on: withoutTimedOut })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_ASettlementDecisionIsIgnored', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...validWork,
      on: {
        ...handlers,
        Answered: (_state: typeof Asked.Type, _fact: typeof Answered.Type) => {},
      },
    })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_WorkHasNoDeadline', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      run: readStore,
      answer: Answer,
      on: handlers,
    })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_AStoreServiceIsCalledOutsideTheMachine', () => {
    const outside = Effect.provide(
      Store.use((store) => store.read('trace-1')),
      liveStore,
    )
    expect(outside).type.not.toBeAssignableTo<Effect.Effect<AnswerType, SourceFailed, never>>()
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_OneStepIsGivenToTheRunner', () => {
    expect(Machine.run).type.not.toBeCallableWith(askedStep, validRun)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_AnUnfinishedMachineIsGivenToTheRunner', () => {
    expect(Machine.run).type.not.toBeCallableWith(unfinishedMachine, validRun)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheInputDoesNotMatchTheMachine', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      input: { traceId: 1 },
    })
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_NameTheMissingServiceInTheError', () => {
    expect<EmptyOptions['layer']>().type.toBe<
      typeof Layer.empty & { readonly 'pass a layer that names its services': Store }
    >()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheRequirementsAreWidenedToUnknown', () => {
    expect(pollingMachine).type.not.toBeAssignableTo<Machine.Machine<PollingInput, Outcomes, Signals, Top>>()
    expect(pollingMachine).type.toBeAssignableTo<Machine.Machine<PollingInput, Outcomes, Signals, Store>>()
  })

  it('Should_Refuse_When_TheLayerIsAny', () => {
    expect<LooseLayerOptions['layer']>().type.toBe<
      typeof looseLayer & { readonly 'pass a layer that names its services': Store }
    >()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerErrorIsAny', () => {
    expect<LooseErrorOptions['layer']>().type.toBe<
      LooseErrorLayer & { readonly 'pass a layer that names its services': Store }
    >()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerRequirementIsAny', () => {
    expect<LooseRequirementOptions['layer']>().type.toBe<
      LooseRequirementLayer & { readonly 'pass a layer that names its services': Store }
    >()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerIsLayerAny', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      layer: layerAny,
    })
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheMachineRequirementIsAny', () => {
    expect<LooseMachineOptions['layer']>().type.toBe<
      typeof liveStore & { readonly 'pass a layer that names its services': Loose }
    >()
    expect(Machine.run).type.not.toBeCallableWith(looseMachine, validRun)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })
})
