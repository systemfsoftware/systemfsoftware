import { Machine, Workflow } from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import { describe, expect, it } from 'tstyche'
import {
  Answer,
  Answered,
  AnswerRead,
  Asked,
  askedStep,
  Expired,
  Failed,
  handlers,
  liveStore,
  looseMachine,
  outcomes,
  Paused,
  pausedStep,
  PollCommand,
  PollDecision,
  pollingMachine,
  pollWorkflow,
  Settled,
  SourceFailed,
  start,
  Store,
  Tick,
  unfinishedMachine,
} from '../__fixtures__/polling.js'
import type { AnswerType, Outcomes, PollingInput, Signals } from '../__fixtures__/polling.js'

const readStore = (state: typeof Asked.Type) => Store.use((store) => store.read(state.traceId))

const validDecide = {
  workflow: pollWorkflow,
  command: (state: typeof Asked.Type, answer: AnswerType) =>
    PollCommand.make({
      traceId: state.traceId,
      value: answer.value,
      echo: answer._tag === 'Echo',
    }),
}

const validWork = {
  run: readStore,
  answer: Answer,
  within: () => 1000,
  decide: validDecide,
  on: handlers,
}

const validRun = {
  input: { traceId: 'trace-1' },
  signals: Stream.empty,
  layer: liveStore,
}

type Top<A = unknown> = A
type Loose = ReturnType<typeof JSON.parse>
type LayerRefusal<Missing> = { readonly 'a service is missing; pass a layer that supplies it': Missing }
type LayerNeedsRefusal<Needs> = {
  readonly 'the layer still needs services; supply them before running the machine': Needs
}
type LayerFailsRefusal<Failure> = { readonly 'the layer can fail; supply a layer that cannot fail': Failure }
type LayerAnyRefusal = { readonly 'pass a layer that names its services; this layer is typed any': never }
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
type UnmetLayer = Layer.Layer<Store, never, Other>
type FailingLayer = Layer.Layer<Store, Error, never>
type UnmetOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, UnmetLayer>
>[1]
type FailingOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, never, FailingLayer>
>[1]
declare const layerAny: Layer.Any

class PollDenied extends Schema.TaggedError<PollDenied, { readonly brand: unique symbol }>()('PollDenied', {
  why: Schema.String,
}) {}

const erringWorkflow = Workflow.make({
  command: PollCommand,
  decision: PollDecision,
  error: PollDenied,
  decide: (command: PollCommand) => Result.succeed(AnswerRead.make({ value: command.value })),
})

const fakeWorkflow = {
  decide: (command: PollCommand) => Result.succeed(AnswerRead.make({ value: command.value })),
}

const Vague = Schema.Struct({ _tag: Schema.String })

const wideFailure = (_state: typeof Asked.Type): Effect.Effect<AnswerType, Machine.Tagged, never> =>
  Effect.map(Effect.fail({ _tag: 'Surprise' }), () => Answered.make({ value: 'x' }))

class Raw extends Context.Service<Raw, {
  readonly go: (traceId: string) => Effect.Effect<AnswerType, SourceFailed>
}>()('@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/Raw') {}

class Other extends Machine.Service<Other, {
  readonly go: () => Effect.Effect<AnswerType, never>
}>()('@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/Other') {}

const otherRun = (state: typeof Asked.Type) => Effect.flatMap(Other.use((other) => other.go()), () => readStore(state))

const otherStep = Machine.work(Asked, { ...validWork, run: otherRun })
const otherMachine = Machine.make({ outcomes, start, states: { Asked: otherStep, Paused: pausedStep } })
type OtherOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store | Other, never, typeof liveStore>
>[1]

const statesRecord: Readonly<Record<string, Machine.State<Machine.Tagged, never, Machine.Tagged, Store>>> = {
  Asked: askedStep,
}

declare const widenedInputMachine: Machine.Machine<Top, Outcomes, Signals, Store>
declare const widenedSignalMachine: Machine.Machine<PollingInput, Outcomes, Machine.Tagged, Store>
declare const rawMachine: Machine.Machine<PollingInput, Outcomes, Signals, Raw>
declare const rawLayer: Layer.Layer<Raw>
declare const mixedLayer: Layer.Layer<Store | Raw>
declare const rawSignals: Stream.Stream<Signals, never, Raw>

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

  it('Should_Refuse_When_AStateMapIsAStringRecord', () => {
    expect(Machine.make).type.not.toBeCallableWith({ outcomes, start, states: statesRecord })
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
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

  it('Should_Refuse_When_ADecisionCaseIsNotAnswered', () => {
    const { AnswerRead: omitted, ...withoutAnswerRead } = handlers
    void omitted
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, on: withoutAnswerRead })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_ADecisionErrorIsNotAnswered', () => {
    const erring = { ...validWork, decide: { ...validDecide, workflow: erringWorkflow } }
    expect(Machine.work).type.not.toBeCallableWith(Asked, erring)
    expect(Machine.work).type.toBeCallableWith(Asked, {
      ...erring,
      on: {
        ...handlers,
        PollDenied: (_state: typeof Asked.Type, error: PollDenied) => Failed.make({ detail: error.why }),
      },
    })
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
        AnswerRead: (_state: typeof Asked.Type, _decision: AnswerRead) => {},
      },
    })
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      run: readStore,
      answer: Answer,
      within: () => 1000,
      on: handlers,
    })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheDeciderIsNotAWorkflowFromThisPackage', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...validWork,
      decide: {
        workflow: fakeWorkflow,
        command: (_state: typeof Asked.Type, _answer: AnswerType): never => {
          throw new Error('the fake workflow has no command')
        },
      },
    })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheFailureTagIsWidenedToString', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: wideFailure })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheAnswerTagIsWidenedToString', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...validWork,
      answer: Vague,
      run: () => Effect.succeed({ _tag: 'Anything' }),
      decide: {
        workflow: pollWorkflow,
        command: (_state: typeof Asked.Type, _answer: { readonly _tag: string }) =>
          PollCommand.make({ traceId: 'trace-1', value: 'v', echo: false }),
      },
    })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_WorkHasNoDeadline', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      run: readStore,
      answer: Answer,
      decide: validDecide,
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

  it('Should_Refuse_When_WorkUsesAPlainContextService', () => {
    const plainRun = (state: typeof Asked.Type) => Raw.use((raw) => raw.go(state.traceId))
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: plainRun })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheRunnerUsesAPlainContextService', () => {
    expect(Machine.run).type.not.toBeCallableWith(rawMachine, {
      ...validRun,
      layer: rawLayer,
    })
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      layer: mixedLayer,
    })
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      signals: rawSignals,
      layer: mixedLayer,
    })
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_ASchemaUnionIsAnOutcome', () => {
    expect(Machine.make).type.not.toBeCallableWith({
      outcomes: [Schema.Union([Settled, Failed, Expired])],
      start,
      states: { Asked: askedStep, Paused: pausedStep },
    })
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
  })

  it('Should_Refuse_When_ASchemaUnionIsASignal', () => {
    expect(Machine.wait).type.not.toBeCallableWith(Paused, {
      signals: [Schema.Union([Tick, Expired])],
      within: () => 500,
      on: { Tick: () => Expired.make({}), Expired: () => Expired.make({}), TimedOut: () => Expired.make({}) },
    })
    expect(Machine.wait).type.toBeCallableWith(Paused, {
      signals: [Tick],
      within: () => 500,
      on: { Tick: () => Expired.make({}), TimedOut: () => Expired.make({}) },
    })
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
    expect(Machine.run).type.not.toBeCallableWith(widenedInputMachine, { ...validRun, input: 5 })
    expect(pollingMachine).type.not.toBeAssignableTo<Machine.Machine<Top, Outcomes, Signals, Store>>()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheSignalIsWidened', () => {
    expect(pollingMachine).type.not.toBeAssignableTo<
      Machine.Machine<PollingInput, Outcomes, Machine.Tagged, Store>
    >()
    expect(Machine.run).type.not.toBeCallableWith(widenedSignalMachine, {
      ...validRun,
      signals: Stream.make({ _tag: 'Nonsense' }),
    })
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_NameOnlyTheMissingServiceInTheError', () => {
    expect<EmptyOptions['layer']>().type.toBe<typeof Layer.empty & LayerRefusal<Store>>()
    expect<OtherOptions['layer']>().type.toBe<typeof liveStore & LayerRefusal<Other>>()
    expect(Machine.run).type.not.toBeCallableWith(otherMachine, validRun)
    expect(Machine.run(otherMachine, validRun)).type.toRaiseError(/a service is missing.*Other/s)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheRequirementsAreWidenedToUnknown', () => {
    expect(pollingMachine).type.not.toBeAssignableTo<Machine.Machine<PollingInput, Outcomes, Signals, Top>>()
    expect(pollingMachine).type.toBeAssignableTo<Machine.Machine<PollingInput, Outcomes, Signals, Store>>()
  })

  it('Should_Refuse_When_TheLayerIsAny', () => {
    expect<LooseLayerOptions['layer']>().type.toBe<typeof looseLayer & LayerAnyRefusal>()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerErrorIsAny', () => {
    expect<LooseErrorOptions['layer']>().type.toBe<LooseErrorLayer & LayerAnyRefusal>()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerRequirementIsAny', () => {
    expect<LooseRequirementOptions['layer']>().type.toBe<LooseRequirementLayer & LayerAnyRefusal>()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_NameOnlyWhatTheLayerStillNeeds_When_ItIsUnmetOrFailing', () => {
    expect<UnmetOptions['layer']>().type.toBe<UnmetLayer & LayerNeedsRefusal<Other>>()
    expect<FailingOptions['layer']>().type.toBe<FailingLayer & LayerFailsRefusal<Error>>()
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_NameOnlyThePlainService_When_TheLayerSuppliesStoreAndRaw', () => {
    expect(Machine.run(pollingMachine, { ...validRun, layer: mixedLayer })).type.toRaiseError(
      /may run in machine work': Raw;/,
    )
  })

  it('Should_Refuse_When_TheLayerIsLayerAny', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      layer: layerAny,
    })
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheMachineRequirementIsAny', () => {
    expect<LooseMachineOptions['layer']>().type.toBe<typeof liveStore & LayerRefusal<Loose>>()
    expect(Machine.run).type.not.toBeCallableWith(looseMachine, validRun)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })
})
