import {
  type ActorStopped,
  type AppliedFor,
  type ControlledActor,
  type EventDecodeRejected,
  IdempotencyKey,
  Machine,
  type SealedMachine,
  type SnapshotWire,
  Transition,
  type TransitionRejected,
  Workflow,
} from '@systemfsoftware/effect-machine'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import type * as Scope from 'effect/Scope'
import { describe, expect, it } from 'tstyche'

type UnknownInput = Schema.Schema.Type<Schema.Unknown>
declare const rejectedWithScope: () => Effect.Effect<void, never, Scope.Scope>
declare const rawEffect: Effect.Effect<string>

const Polling = Schema.Struct({ nextPollAtMillis: Schema.Finite })
const Waiting = Schema.Struct({ deadlineAtMillis: Schema.Finite })
const Settled = Schema.Struct({ value: Schema.String })
const States = { Polling, Waiting, Settled }
const Input = Schema.Struct({ startedAtMillis: Schema.Finite })

const draft = Machine.define({
  id: 'probe',
  version: 1,
  input: Input,
  states: States,
  initial: 'Polling',
  final: ['Settled'],
  events: {},
  context: () => ({ nextPollAtMillis: 10 }),
  onRejected: () => Effect.void,
})

const wired = Machine.wire(draft, {
  Polling: () =>
    Machine.after({
      name: 'poll',
      at: (inner) => {
        expect(inner).type.toBe<{ readonly nextPollAtMillis: number }>()
        return inner.nextPollAtMillis
      },
      to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
    }),
  Waiting: () =>
    Machine.after({
      name: 'deadline',
      at: (inner) => inner.deadlineAtMillis,
      to: () => Transition.to('Settled', { value: 'done' }),
    }),
})

class Http extends Context.Service<Http, { readonly get: string }>()(
  '@systemfsoftware/effect-machine/test-types/machine-surface.tst/Http',
) {}
class Telemetry extends Context.Service<Telemetry, { readonly record: string }>()(
  '@systemfsoftware/effect-machine/test-types/machine-surface.tst/Telemetry',
) {}
class Config extends Context.Service<Config, { readonly value: string }>()(
  '@systemfsoftware/effect-machine/test-types/machine-surface.tst/Config',
) {}
class Extra extends Context.Service<Extra, { readonly value: string }>()(
  '@systemfsoftware/effect-machine/test-types/machine-surface.tst/Extra',
) {}

const ServiceStates = { Running: Schema.Struct({}), Done: Schema.Struct({ value: Schema.String }) }
const serviceMachine = Machine.finalize(
  Machine.wire(
    Machine.define({
      id: 'services',
      version: 1,
      input: Schema.Struct({}),
      states: ServiceStates,
      initial: 'Running',
      final: ['Done'],
      events: {},
      context: () => ({}),
      onRejected: () => Effect.void,
    }),
    {
      Running: () =>
        Machine.entries(
          Machine.notify({ run: () => Effect.asVoid(Http) }),
          Machine.notify({ run: () => Effect.asVoid(Telemetry) }),
        ),
    },
  ),
  { Done: (context) => Result.succeed(context.value) },
)

declare const bothLayers: Layer.Layer<Http | Telemetry>
declare const httpLayer: Layer.Layer<Http>
declare const residualLayer: Layer.Layer<Http | Telemetry, never, Config>
declare const erroringLayer: Layer.Layer<Http | Telemetry, string>
declare const unknownLayer: Layer.Layer<UnknownInput>
declare const supersetLayer: Layer.Layer<Http | Telemetry | Extra>

type WithUnknownR<M> = M extends SealedMachine<
  infer Id,
  infer Version,
  infer Input,
  infer States,
  infer Initial,
  infer Final,
  infer Events,
  infer _R,
  infer Out,
  infer Err,
  infer OnDecisionErr
> ? SealedMachine<
    Id,
    Version,
    Input,
    States,
    Initial,
    Final,
    Events,
    UnknownInput,
    Out,
    Err,
    OnDecisionErr
  >
  : never

describe('Machine service closure', () => {
  it('Should_RefuseAnErasedRequirement_When_TheMachineIsSealed', () => {
    expect(serviceMachine).type.not.toBeAssignableTo<WithUnknownR<typeof serviceMachine>>()
  })

  it('Should_RejectAMissingService_When_RunMainReceivesAPartialLayer', () => {
    expect(Machine.runMain).type.toBeCallableWith(serviceMachine, { input: {}, layer: bothLayers })
    expect(Machine.runMain).type.not.toBeCallableWith(serviceMachine, { input: {}, layer: httpLayer })
  })

  it('Should_RejectAnEmptyLayer_When_TheMachineRequiresServices', () => {
    expect(Machine.runMain).type.not.toBeCallableWith(serviceMachine, { input: {}, layer: Layer.empty })
  })

  it('Should_RejectResidualInput_When_TheLayerIsNotSelfContained', () => {
    expect(Machine.runMain).type.not.toBeCallableWith(serviceMachine, { input: {}, layer: residualLayer })
  })

  it('Should_RejectLayerConstructionErrors_When_TheRunnerHasNoErrorChannelForThem', () => {
    expect(Machine.runMain).type.not.toBeCallableWith(serviceMachine, { input: {}, layer: erroringLayer })
  })

  it('Should_RejectUnknownLayerOutput_When_TheLayerOverclaims', () => {
    expect(Machine.runMain).type.not.toBeCallableWith(serviceMachine, { input: {}, layer: unknownLayer })
  })

  it('Should_AcceptAKnownSuperset_When_TheLayerProvidesEveryRequirement', () => {
    expect(Machine.runMain).type.toBeCallableWith(serviceMachine, { input: {}, layer: supersetLayer })
    expect(Machine.runMain(serviceMachine, { input: {}, layer: bothLayers })).type.toBe<Promise<string>>()
  })

  it('Should_PreserveOnlyScope_When_AllServicesAreProvided', () => {
    const program = Machine.runUntilFinal(serviceMachine, {}).pipe(Effect.provide(bothLayers))
    expect(program).type.toBe<Effect.Effect<string, Schema.SchemaError, Scope.Scope>>()
    expect(program.pipe(Effect.scoped)).type.toBe<Effect.Effect<string, Schema.SchemaError, never>>()
  })
})

describe('Machine construction', () => {
  it('Should_InferTheWireContext_When_UsingAfter', () => {
    expect(wired).type.toHaveProperty('id')
  })

  it('Should_RefuseAnExtraWireKey_When_AStateIsFinal', () => {
    expect(Machine.wire).type.not.toBeCallableWith(draft, {
      Polling: () =>
        Machine.after({
          name: 'poll',
          at: () => 1,
          to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
        }),
      Waiting: () =>
        Machine.after({
          name: 'deadline',
          at: () => 2,
          to: () => Transition.to('Settled', { value: 'done' }),
        }),
      Settled: () =>
        Machine.after({
          name: 'never',
          at: () => 3,
          to: () => Transition.to('Settled', { value: 'done' }),
        }),
    })
  })

  it('Should_RefuseTheWrongInitialContext_When_DefiningASMachine', () => {
    expect(Machine.define).type.not.toBeCallableWith({
      id: 'bad',
      version: 1,
      input: Input,
      states: States,
      initial: 'Polling',
      final: ['Settled'],
      events: {},
      context: () => ({ deadlineAtMillis: 10 }),
      onRejected: () => Effect.void,
    })
  })

  it('Should_RefuseAWrongFinalHandlerContext_When_Finalizing', () => {
    expect(Machine.finalize).type.not.toBeCallableWith(wired, {
      Settled: (context: { readonly wrong: number }) => Result.succeed(context.wrong),
    })
  })

  it('Should_InferContextsThroughEntries_When_TwoTimersShareAState', () => {
    const entriesWired = Machine.wire(draft, {
      Polling: () =>
        Machine.entries(
          Machine.after({
            name: 'poll',
            at: (inner) => inner.nextPollAtMillis,
            to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
          }),
          Machine.after({
            name: 'poll-two',
            at: (inner) => inner.nextPollAtMillis + 1,
            to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
          }),
        ),
      Waiting: () =>
        Machine.entries(
          Machine.after({
            name: 'deadline',
            at: (inner) => inner.deadlineAtMillis,
            to: () => Transition.to('Settled', { value: 'done' }),
          }),
          Machine.after({
            name: 'deadline-two',
            at: (inner) => inner.deadlineAtMillis + 1,
            to: () => Transition.to('Settled', { value: 'done' }),
          }),
        ),
    })
    expect(entriesWired).type.toHaveProperty('id')
  })

  it('Should_InferConcreteFinalOutput_When_Finalized', () => {
    const sealed = Machine.finalize(wired, {
      Settled: (context) => Result.succeed(context.value),
    })
    expect(sealed).type.toBeAssignableTo<typeof sealed>()
  })

  it('Should_RequireAnErrorHandlerOnlyForAFallibleMutation', () => {
    expect(Machine.mutate).type.toBeCallableWith({
      idempotencyKey: () => IdempotencyKey.make('infallible'),
      run: () => Effect.void,
      onDone: () => Transition.to('Settled', { value: 'done' }),
    })
    expect(Machine.mutate).type.not.toBeCallableWith({
      idempotencyKey: () => IdempotencyKey.make('fallible'),
      run: () => Effect.fail('failed'),
      onDone: () => Transition.to('Settled', { value: 'done' }),
    })
  })

  it('Should_RefuseAPlainString_When_AMutationKeyIsRequired', () => {
    expect(Machine.mutate).type.not.toBeCallableWith({
      idempotencyKey: () => 'plain',
      run: () => Effect.void,
      onDone: () => Transition.to('Settled', { value: 'done' }),
    })
  })

  it('Should_RefuseMissingStatesAndCurriedConstruction', () => {
    expect(Machine.wire).type.not.toBeCallableWith(draft, {})
    expect(Machine.wire).type.not.toBeCallableWith({})
    expect(Machine.finalize).type.not.toBeCallableWith({})
  })

  it('Should_RequireTerminalHandlersToReturnResult', () => {
    expect(Machine.finalize).type.not.toBeCallableWith(wired, {
      Settled: () => Effect.succeed('not-a-result'),
    })
    expect(Machine.finalize).type.not.toBeCallableWith(wired, {
      Settled: () => 'not-a-result',
    })
  })

  it('Should_RejectScopeFromTheLateRejectionHandler', () => {
    expect(Machine.define).type.not.toBeCallableWith({
      id: 'scope-rejection',
      version: 1,
      input: Input,
      states: States,
      initial: 'Polling',
      final: ['Settled'],
      events: {},
      context: () => ({ nextPollAtMillis: 10 }),
      onRejected: rejectedWithScope,
    })
  })
})

const readDecision = Workflow.make({
  command: Schema.Struct({ context: Polling, value: Schema.Finite }),
  decision: Transition.directiveSchema(States),
  error: Schema.Never,
  decide: ({ value }) => Result.succeed(Transition.to('Settled', { value: String(value) })),
})

const EventStates = { Idle: Schema.Struct({}), Done: Schema.Struct({}) }
const EventSchemas = { Inc: Schema.Struct({ type: Schema.Literal('Inc') }) }
const eventDecision = Workflow.make({
  command: Schema.Struct({ context: EventStates.Idle, event: EventSchemas.Inc }),
  decision: Transition.directiveSchema(EventStates),
  error: Schema.Never,
  decide: () => Result.succeed(Transition.to('Done', {})),
})
declare const unbrandedEventDecision: {
  readonly decide: (command: Parameters<typeof eventDecision.decide>[0]) => ReturnType<typeof eventDecision.decide>
}

const wrongEventDecision = Workflow.make({
  command: Schema.Struct({
    context: EventStates.Idle,
    event: Schema.Struct({ type: Schema.Literal('Other') }),
  }),
  decision: Transition.directiveSchema(EventStates),
  error: Schema.Never,
  decide: () => Result.succeed(Transition.to('Done', {})),
})
declare const exactActor: ControlledActor<typeof States, typeof EventSchemas, string, 'final-error', 'event-error'>

const eventDraft = Machine.define({
  id: 'events',
  version: 1,
  input: Schema.Struct({}),
  states: EventStates,
  initial: 'Idle',
  final: ['Done'],
  events: EventSchemas,
  context: () => ({}),
  onRejected: () => Effect.void,
})

const observe = <R>(source: Effect.Effect<number, 'down', R>) =>
  Machine.finalize(
    Machine.wire(draft, {
      Polling: () =>
        Machine.read({
          run: () => source,
          decide: readDecision,
          onTaskError: (error) => Transition.to('Settled', { value: error }),
        }),
      Waiting: () =>
        Machine.entries(
          Machine.after({
            name: 'deadline',
            at: (context) => context.deadlineAtMillis,
            to: () => Transition.to('Settled', { value: 'done' }),
          }),
          Machine.notify({ run: () => Effect.ignore(source) }),
        ),
    }),
    { Settled: (context) => Result.succeed(context.value) },
  )
declare const httpSource: Effect.Effect<number, 'down', Http>

describe('Machine decision boundaries', () => {
  it('Should_KeepTheServicesOfAGenericTask_When_TheMachineIsWired', () => {
    expect(Machine.runUntilFinal(observe(httpSource), { startedAtMillis: 0 })).type.toBe<
      Effect.Effect<string, Schema.SchemaError, Http | Scope.Scope>
    >()
  })

  it('Should_AcceptAnInfallibleReadWithoutAnErrorHandler', () => {
    expect(Machine.read).type.toBeCallableWith({
      run: () => Effect.succeed(1),
      decide: readDecision,
    })
  })

  it('Should_RequireAnErrorHandler_When_AReadCanFail', () => {
    expect(Machine.read).type.not.toBeCallableWith({
      run: () => Effect.fail('unreachable'),
      decide: readDecision,
    })
    expect(Machine.read).type.not.toBeCallableWith({
      run: () => Effect.succeed(1),
      decode: Schema.Finite,
      decide: readDecision,
    })
  })

  it('Should_RefuseUnbrandedDecisionObjects', () => {
    expect(Machine.on).type.not.toBeCallableWith('Inc', { decide: unbrandedEventDecision })
    expect(Machine.after).type.not.toBeCallableWith({
      name: 'unbranded',
      at: () => 1,
      decide: unbrandedEventDecision,
    })
  })

  it('Should_RefuseUnknownEventsAndMismatchedPayloads', () => {
    expect(Machine.wire).type.not.toBeCallableWith(eventDraft, {
      Idle: () => Machine.on('Missing', { decide: eventDecision }),
    })
    expect(Machine.wire).type.not.toBeCallableWith(eventDraft, {
      Idle: () => Machine.on('Inc', { decide: wrongEventDecision }),
    })
  })

  it('Should_PublishExactActorChannels', () => {
    expect(exactActor.send({ type: 'Inc' })).type.toBe<
      Effect.Effect<
        AppliedFor<typeof States>,
        | TransitionRejected<Schema.Schema.Type<typeof EventSchemas.Inc>>
        | ActorStopped
        | EventDecodeRejected
        | 'event-error',
        never
      >
    >()
    expect(exactActor.snapshot).type.toBe<Effect.Effect<SnapshotWire, Schema.SchemaError, never>>()
    expect(exactActor.awaitFinal).type.toBe<Effect.Effect<string, 'final-error', never>>()
  })

  it('Should_RefuseUnsealedRunnerInputs', () => {
    expect(Machine.runUntilFinal).type.not.toBeCallableWith(draft, { startedAtMillis: 0 })
    expect(Machine.runUntilFinal).type.not.toBeCallableWith(wired, { startedAtMillis: 0 })
    expect(Machine.runUntilFinal).type.not.toBeCallableWith(rawEffect, { startedAtMillis: 0 })
    expect(Machine.runUntilFinal).type.not.toBeCallableWith(eventDecision, {})
  })
})
