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

type Top<A = unknown> = A

const readStore = (state: typeof Asked.Type) => Store.calls.read(state.traceId)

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

type Loose = ReturnType<typeof JSON.parse>
type LayerRefusal<Missing> = { readonly 'a service is missing; pass a layer that supplies it': Missing }
type LayerNeedsRefusal<Needs> = {
  readonly 'the layer still needs services; supply them before running the machine': Needs
}
type LayerFailsRefusal<Failure> = {
  readonly 'the layer can fail; supply a layer that cannot fail': Failure
}
type LayerAnyRefusal = { readonly 'pass a layer that names its services; this layer is typed any': never }
declare const looseLayer: Layer.Layer<Loose>
declare const layerUnknown: Layer.Layer<Top>
declare const layerObject: Layer.Layer<object>
declare const layerEmptyObject: Layer.Layer<{}>
type LooseErrorLayer = Layer.Layer<Store, Loose, never>
type LooseRequirementLayer = Layer.Layer<Store, never, Loose>
type LooseErrorOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, LooseErrorLayer>
>[1]
type LooseRequirementOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, LooseRequirementLayer>
>[1]
type EmptyOptions = Parameters<typeof Machine.run<PollingInput, Outcomes, Signals, Store, typeof Layer.empty>>[1]
type LooseLayerOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, typeof looseLayer>
>[1]
type LooseMachineOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Loose, typeof liveStore>
>[1]
type UnmetLayer = Layer.Layer<Store, never, Other>
type FailingLayer = Layer.Layer<Store, Error, never>
type UnmetOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, UnmetLayer>
>[1]
type FailingOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store, FailingLayer>
>[1]
declare const layerAny: Layer.Any

class PollDenied extends Schema.TaggedError<PollDenied, { readonly brand: unique symbol }>()('PollDenied', {
  why: Schema.String,
}) {}

const erringWorkflow = Workflow.make({
  name: 'test.erring_workflow',
  command: PollCommand,
  decision: PollDecision,
  error: PollDenied,
  decide: (command: PollCommand) => Result.succeed(AnswerRead.make({ value: command.value })),
})

const fakeWorkflow = {
  decide: (command: PollCommand) => Result.succeed(AnswerRead.make({ value: command.value })),
}

const Vague = Schema.Struct({ _tag: Schema.String })

const CollisionId: unique symbol = Symbol.for(
  '@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/Collision',
)
type CollisionId = typeof CollisionId

class CollisionOk extends Schema.TaggedClass<CollisionOk, { readonly brand: unique symbol }>()('CollisionOk', {}) {
  readonly [CollisionId] = CollisionId
}

class CollisionSourceFailed
  extends Schema.TaggedClass<CollisionSourceFailed, { readonly brand: unique symbol }>()('SourceFailed', {
    value: Schema.String,
  })
{
  readonly [CollisionId] = CollisionId
}

class CollisionUndecodable
  extends Schema.TaggedClass<CollisionUndecodable, { readonly brand: unique symbol }>()('Undecodable', {
    value: Schema.String,
  })
{
  readonly [CollisionId] = CollisionId
}

class CollisionTimedOut extends Schema.TaggedClass<CollisionTimedOut, { readonly brand: unique symbol }>()('TimedOut', {
  value: Schema.String,
}) {
  readonly [CollisionId] = CollisionId
}

class CollisionErrorSourceFailed
  extends Schema.TaggedError<CollisionErrorSourceFailed, { readonly brand: unique symbol }>()('SourceFailed', {
    value: Schema.String,
  })
{}

class CollisionErrorUndecodable
  extends Schema.TaggedError<CollisionErrorUndecodable, { readonly brand: unique symbol }>()('Undecodable', {
    value: Schema.String,
  })
{}

class Collide extends Schema.TaggedClass<Collide, { readonly brand: unique symbol }>()('Collide', {
  value: Schema.String,
}) {
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

const collideFailure = Workflow.make({
  name: 'test.collide_failure',
  command: Collide,
  decision: Schema.Union([CollisionOk, CollisionSourceFailed]),
  error: Schema.Never,
  decide: (answer: Collide) => Result.succeed(CollisionSourceFailed.make({ value: answer.value })),
})

const collideUndecodable = Workflow.make({
  name: 'test.collide_undecodable',
  command: Collide,
  decision: Schema.Union([CollisionOk, CollisionUndecodable]),
  error: Schema.Never,
  decide: (answer: Collide) => Result.succeed(CollisionUndecodable.make({ value: answer.value })),
})

const collideTimedOut = Workflow.make({
  name: 'test.collide_timed_out',
  command: Collide,
  decision: Schema.Union([CollisionOk, CollisionTimedOut]),
  error: Schema.Never,
  decide: (answer: Collide) => Result.succeed(CollisionTimedOut.make({ value: answer.value })),
})

const collideErrorFailure = Workflow.make({
  name: 'test.collide_error_failure',
  command: Collide,
  decision: CollisionOk,
  error: CollisionErrorSourceFailed,
  decide: (_answer: Collide) => Result.succeed(CollisionOk.make({})),
})

const collideErrorUndecodable = Workflow.make({
  name: 'test.collide_error_undecodable',
  command: Collide,
  decision: CollisionOk,
  error: CollisionErrorUndecodable,
  decide: (_answer: Collide) => Result.succeed(CollisionOk.make({})),
})

const collisionOn = {
  CollisionOk: () => Paused.make({ traceId: 'x' }),
  SourceFailed: () => Failed.make({ detail: 'x' }),
  Undecodable: () => Failed.make({ detail: 'x' }),
  TimedOut: () => Expired.make({}),
}

const collisionBase = {
  run: readStore,
  answer: Answer,
  within: () => 1000,
  on: collisionOn,
}

const collisionCommand = (_state: typeof Asked.Type, answer: AnswerType) => Collide.make({ value: answer.value })

const Ghost = Schema.TaggedStruct('Ghost', {})

const plainEffectRun = (_state: typeof Asked.Type) => Effect.succeed(Answered.make({ value: 'x' }))

class WideService extends Machine.Service<WideService, {
  readonly read: (traceId: string) => Effect.Effect<AnswerType, Machine.Tagged>
}>()('@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/WideService') {}

const wideFailureRun = (state: typeof Asked.Type) => WideService.calls.read(state.traceId)

class Other extends Machine.Service<Other, {
  readonly go: () => Effect.Effect<AnswerType, SourceFailed>
}>()('@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/Other') {}

const otherRun = (_state: typeof Asked.Type) => Other.calls.go()
const otherStep = Machine.work(Asked, { ...validWork, run: otherRun })
const otherMachine = Machine.make({ outcomes, start, states: { Asked: otherStep, Paused: pausedStep } })
const otherLive = Other.layer({ go: () => Effect.succeed(Answered.make({ value: 'other' })) })

type WideServiceKey = { readonly key: string; readonly Service: object }

const widenedKeyLayer = (() => {
  const key: Context.Key<WideServiceKey, Other['Service']> = Other
  return Layer.effect(key, Effect.provide(Other, otherLive))
})()
declare const wideServiceKeyLayer: Layer.Layer<WideServiceKey>
declare const wideShapeIdLayer: Layer.Layer<Context.ServiceClass.Shape<Store['key'], object>>
declare const wideShapeStringLayer: Layer.Layer<Context.ServiceClass.Shape<string, object>>
declare const wideShapeLooseLayer: Layer.Layer<Context.ServiceClass.Shape<Loose, Loose>>

const SharedServiceId = '@systemfsoftware/effect-machine/test-types/test/machine-surface.tst/Shared'

class Alpha extends Machine.Service<Alpha, {
  readonly read: () => Effect.Effect<AnswerType, SourceFailed>
}>()(SharedServiceId) {}

class Beta extends Machine.Service<Beta, {
  readonly read: (traceId: string) => Effect.Effect<AnswerType, SourceFailed>
}>()(SharedServiceId) {}

class Gamma extends Machine.Service<Gamma, {
  readonly read: () => Effect.Effect<AnswerType, SourceFailed>
}>()(SharedServiceId) {}

const alphaRun = (_state: typeof Asked.Type) => Alpha.calls.read()
const alphaStep = Machine.work(Asked, { ...validWork, run: alphaRun })
const alphaLive = Alpha.layer({ read: () => Effect.succeed(Answered.make({ value: 'alpha' })) })
const alphaMachine = Machine.make({ outcomes, start, states: { Asked: alphaStep, Paused: pausedStep } })
const betaLayer = Beta.layer({ read: (traceId) => Effect.succeed(Answered.make({ value: traceId })) })
const gammaLayer = Gamma.layer({ read: () => Effect.succeed(Answered.make({ value: 'gamma' })) })
type OtherOptions = Parameters<
  typeof Machine.run<PollingInput, Outcomes, Signals, Store | Other, typeof liveStore>
>[1]

const statesRecord: Readonly<Record<string, Machine.State<Machine.Tagged, never, Machine.Tagged, Store>>> = {
  Asked: askedStep,
}

declare const widenedInputMachine: Machine.Machine<Top, Outcomes, Signals, Store>
declare const widenedSignalMachine: Machine.Machine<PollingInput, Outcomes, Machine.Tagged, Store>
declare const serviceSignals: Stream.Stream<Signals, never, Store>
declare const handMadeCall: {
  readonly answer: typeof Answered.Type
  readonly failure: SourceFailed
  readonly service: typeof Store
}
declare const looseAnswerCall: Machine.Call<Loose, SourceFailed, Store>
declare const looseFailureCall: Machine.Call<AnswerType, Loose, Store>
declare const looseServiceCall: Machine.Call<AnswerType, SourceFailed, Loose>
declare const unknownAnswerCall: Machine.Call<Top, SourceFailed, Store>
declare const unknownFailureCall: Machine.Call<AnswerType, Top, Store>
declare const unknownServiceCall: Machine.Call<AnswerType, SourceFailed, Top>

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
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: wideFailureRun })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheAnswerTagIsWidenedToString', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...validWork,
      answer: Vague,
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

  it('Should_Refuse_When_RunReturnsAPlainEffect', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: plainEffectRun })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_RunReadsOrForkCallsAroundTheCall', () => {
    expect(Machine.work(Asked, {
      ...validWork,
      run: (state) =>
        Effect.flatMap<Context.Context<Store>, never, Store, AnswerType, SourceFailed, Store>(
          Effect.context<Store>(),
          () => Store.calls.read(state.traceId),
        ),
    })).type.toRaiseError()
    expect(Machine.work(Asked, {
      ...validWork,
      run: (state) => Effect.forkDetach<AnswerType, SourceFailed, Store>(Store.calls.read(state.traceId)),
    })).type.toRaiseError()
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheCallLeavesTheMachine', () => {
    expect(Effect.gen(function*(): Generator<Effect.Effect<never, never, never>, never, never> {
      yield* Store.calls.read('trace-1')
      return yield* Effect.never
    })).type.toRaiseError()
    expect(Store.calls.read('trace-1').pipe(Effect.as('x'))).type.toRaiseError(/Property 'pipe' does not exist/i)
    expect(Effect.provide(Store.calls.read('trace-1'), liveStore)).type.toRaiseError(
      /No overload matches|not assignable/i,
    )
    expect(Effect.runPromise(Store.calls.read('trace-1'))).type.toRaiseError(
      /missing the following properties from type 'Effect/i,
    )
  })

  it('Should_Refuse_When_TheServiceValueIsTakenFromTheLayer', () => {
    expect(Store.use((store): Effect.Effect<string, never, never> => store.read('trace-1'))).type.toRaiseError(
      /Property 'read' does not exist/i,
    )
    expect(Effect.flatMap(Store, (store): Effect.Effect<string, never, never> => store.read('trace-1'))).type
      .toRaiseError(
        /Property 'read' does not exist/i,
      )
  })

  it('Should_Refuse_When_TheCallIsHandMadeOrItsPartsAreWidened', () => {
    expect(handMadeCall).type.not.toBeAssignableTo<Machine.Call<AnswerType, SourceFailed, Store>>()
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => handMadeCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => looseAnswerCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => looseFailureCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => looseServiceCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => unknownAnswerCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => unknownFailureCall })
    expect(Machine.work).type.not.toBeCallableWith(Asked, { ...validWork, run: () => unknownServiceCall })
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheCallServiceIsWidenedByAnnotation', () => {
    type Wide = { readonly key: string; readonly Service: object }
    expect(Store.calls.read('trace-1')).type.not.toBeAssignableTo<Machine.Call<AnswerType, SourceFailed, Wide>>()
    expect(Store.calls.read('trace-1')).type.toBeAssignableTo<Machine.Call<AnswerType, SourceFailed, Store>>()
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_Refuse_When_TheSignalStreamNeedsAService', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, {
      ...validRun,
      signals: serviceSignals,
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

  it('Should_Refuse_When_TheLayerServicesAreUnknown', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: layerUnknown })
    expect(Machine.run({ ...validRun, layer: layerUnknown })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: layerUnknown })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: layerUnknown })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServicesAreObject', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: layerObject })
    expect(Machine.run({ ...validRun, layer: layerObject })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: layerObject })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: layerObject })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServicesAreAnEmptyObject', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: layerEmptyObject })
    expect(Machine.run({ ...validRun, layer: layerEmptyObject })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: layerEmptyObject })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: layerEmptyObject })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_AWidenedKeyLayerHidesAMissingService', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: widenedKeyLayer })
    expect(Machine.run({ ...validRun, layer: widenedKeyLayer })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: widenedKeyLayer })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: widenedKeyLayer })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServiceKeyIsWidened', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: wideServiceKeyLayer })
    expect(Machine.run({ ...validRun, layer: wideServiceKeyLayer })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: wideServiceKeyLayer })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: wideServiceKeyLayer })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServiceShapeIdIsWidened', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: wideShapeIdLayer })
    expect(Machine.run({ ...validRun, layer: wideShapeIdLayer })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: wideShapeIdLayer })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: wideShapeIdLayer })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServiceShapeIsWide', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: wideShapeStringLayer })
    expect(Machine.run({ ...validRun, layer: wideShapeStringLayer })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: wideShapeStringLayer })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: wideShapeStringLayer })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TheLayerServiceShapeIsLoose', () => {
    expect(Machine.run).type.not.toBeCallableWith(pollingMachine, { ...validRun, layer: wideShapeLooseLayer })
    expect(Machine.run({ ...validRun, layer: wideShapeLooseLayer })).type.not.toBeCallableWith(pollingMachine)
    expect(Machine.run(pollingMachine, { ...validRun, layer: wideShapeLooseLayer })).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run({ ...validRun, layer: wideShapeLooseLayer })(pollingMachine)).type.toRaiseError(
      /a service is missing[\s\S]*Store/,
    )
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Accept_MergedLayersAndExtraServices', () => {
    expect(Machine.run).type.toBeCallableWith(otherMachine, {
      ...validRun,
      layer: Layer.merge(otherLive, liveStore),
    })
    expect(Machine.run).type.toBeCallableWith(otherMachine, {
      ...validRun,
      layer: Layer.mergeAll(otherLive, liveStore),
    })
    expect(Machine.run).type.toBeCallableWith(otherMachine, {
      ...validRun,
      layer: (() => {
        const merged = Layer.merge(otherLive, liveStore)
        return merged
      })(),
    })
    expect(Machine.run({
      ...validRun,
      layer: Layer.merge(otherLive, liveStore),
    })).type.toBeCallableWith(otherMachine)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, {
      ...validRun,
      layer: Layer.merge(liveStore, otherLive),
    })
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

  it('Should_Refuse_When_AnOutcomeOrStateSchemaTagIsWidened', () => {
    expect(Machine.make).type.not.toBeCallableWith({
      outcomes: [Vague],
      start,
      states: { Asked: askedStep, Paused: pausedStep },
    })
    expect(Machine.work).type.not.toBeCallableWith(Vague, validWork)
    expect(Machine.wait).type.not.toBeCallableWith(Vague, {
      signals: [Tick],
      within: () => 500,
      on: { Tick: () => Expired.make({}), TimedOut: () => Expired.make({}) },
    })
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
  })

  it('Should_Refuse_When_AHandlerTagIsSharedByTwoFacts', () => {
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...collisionBase,
      decide: { workflow: collideFailure, command: collisionCommand },
    })
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...collisionBase,
      decide: { workflow: collideUndecodable, command: collisionCommand },
    })
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...collisionBase,
      decide: { workflow: collideTimedOut, command: collisionCommand },
    })
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...collisionBase,
      decide: { workflow: collideErrorFailure, command: collisionCommand },
    })
    expect(Machine.work).type.not.toBeCallableWith(Asked, {
      ...collisionBase,
      decide: { workflow: collideErrorUndecodable, command: collisionCommand },
    })
    expect(Machine.work(Asked, {
      ...collisionBase,
      decide: { workflow: collideFailure, command: collisionCommand },
    })).type.toRaiseError(/a handler tag is shared by two different facts[\s\S]*SourceFailed/)
    expect(Machine.work(Asked, {
      ...collisionBase,
      decide: { workflow: collideUndecodable, command: collisionCommand },
    })).type.toRaiseError(/a handler tag is shared by two different facts[\s\S]*Undecodable/)
    expect(Machine.work(Asked, {
      ...collisionBase,
      decide: { workflow: collideTimedOut, command: collisionCommand },
    })).type.toRaiseError(/a handler tag is shared by two different facts[\s\S]*TimedOut/)
    expect(Machine.work).type.toBeCallableWith(Asked, validWork)
  })

  it('Should_NameTheMissingStateOrOutcomeInTheError', () => {
    expect(Machine.make({
      outcomes,
      start,
      states: { Asked: askedStep },
    })).type.toRaiseError(/Paused/)
    expect(Machine.make({
      outcomes: [Settled],
      start,
      states: { Asked: askedStep, Paused: pausedStep },
    })).type.toRaiseError(/Failed/)
    expect(Machine.make({
      outcomes,
      start: () => Ghost.make({}),
      states: { Asked: askedStep, Paused: pausedStep },
    })).type.toRaiseError(/Ghost/)
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
  })

  it('Should_Refuse_When_AWaitStateHasNoDeadlineOrHandler', () => {
    expect(Machine.wait).type.not.toBeCallableWith(Paused, {
      signals: [Tick],
      on: { Tick: () => Expired.make({}), TimedOut: () => Expired.make({}) },
    })
    expect(Machine.wait).type.not.toBeCallableWith(Paused, {
      signals: [Tick],
      within: () => 500,
      on: {},
    })
    expect(Machine.wait).type.toBeCallableWith(Paused, {
      signals: [Tick],
      within: () => 500,
      on: { Tick: () => Expired.make({}), TimedOut: () => Expired.make({}) },
    })
  })

  it('Should_Refuse_When_StartReturnsAnUndeclaredStateOrOutcome', () => {
    expect(Machine.make).type.not.toBeCallableWith({
      outcomes,
      start: () => Ghost.make({}),
      states: { Asked: askedStep, Paused: pausedStep },
    })
    expect(Machine.make).type.toBeCallableWith({ outcomes, start, states: { Asked: askedStep, Paused: pausedStep } })
  })

  it('Should_Accept_TheCurriedRunForm', () => {
    expect(Machine.run(validRun)).type.toBeCallableWith(pollingMachine)
    expect(Machine.run(validRun)).type.not.toBeCallableWith(otherMachine)
    expect(Machine.run).type.toBeCallableWith(pollingMachine, validRun)
  })

  it('Should_Refuse_When_TwoServicesShareAnIdWithDifferentShapes', () => {
    expect(Machine.run).type.not.toBeCallableWith(alphaMachine, { ...validRun, layer: betaLayer })
    expect(Machine.run).type.toBeCallableWith(alphaMachine, {
      ...validRun,
      layer: alphaLive,
    })
    expect(Machine.run).type.toBeCallableWith(alphaMachine, {
      ...validRun,
      layer: gammaLayer,
    })
  })
})
