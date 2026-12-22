import { Context, Layer } from 'effect'
import type { Duration, Effect, Schema, Stream } from 'effect'
import { dual } from 'effect/Function'
import { bridge } from './internal/vendor-bridge.js'
import { WorkflowTypeId } from './WorkflowBrand.js'
import type { WorkflowBrand, WorkflowSchemas } from './WorkflowBrand.js'

type TagRecord<Tag extends string> = Readonly<Record<'_tag', Tag>>

/** A value the machine can name by its tag. */
export type Tagged = TagRecord<string>

type TaggedSchema = Schema.Codec<Tagged, Tagged, never, never>
type SingleTaggedSchema = TaggedSchema & { readonly members?: never }

type LiveTagGuard<Value> = [Value] extends [never]
  ? { readonly 'each schema must carry a literal tag, not never': never }
  : string extends TagOfFacts<Value> ? { readonly 'each schema must carry a literal tag, not string': never }
  : object

type AnswerTagGuard<Answer extends TaggedSchema> = LiveTagGuard<Answer['Type']>

const TimedOutTag: TagRecord<'TimedOut'> = { _tag: 'TimedOut' }

/** A state's own time ran out, and when. */
export type TimedOut = typeof TimedOutTag & { readonly at: number }

const UndecodableTag: TagRecord<'Undecodable'> = { _tag: 'Undecodable' }

/** The work answered with a value the answer schema could not decode. */
export type Undecodable = typeof UndecodableTag & { readonly message: string }

type TagOf<T> = T extends Readonly<Record<'_tag', infer Tag extends string>> ? Tag : never

declare const CallId: unique symbol

/**
 * One opaque service call: the value a machine's `run` returns. It is not an
 * Effect and only the library can execute it.
 */
export interface Call<Answer, Failure, Service> {
  readonly [CallId]: {
    readonly answer: Answer
    readonly failure: Failure
    readonly service: (service: Service) => Service
  }
}

declare const Shut: unique symbol

/** The sealed value a Machine.Service layer holds: it has no callable members. */
export interface Closed<Shape> {
  readonly [Shut]: {
    readonly shape: Shape
    readonly exact: (shape: Shape) => Shape
  }
}

type Method<A = unknown, E = unknown> = (...args: ReadonlyArray<never>) => Effect.Effect<A, E>

/**
 * A service whose methods are opaque calls from the machine author's side.
 * Declare it as a class that extends `Machine.Service<Self, Shape>()('id')`,
 * call `Self.calls.method(args)` in `run`, and give the machine
 * `Self.layer(live)` as its layer.
 */
export const Service =
  <Self, Shape extends { readonly [K in keyof Shape]: Method }>() => <const Id extends string>(id: Id) => {
    const Tag = Context.Service<Self, Closed<Shape>>()(id)
    const calls = bridge.callNamespace<Self, Shape>(Tag)
    const layer = (live: Shape): Layer.Layer<Self> => bridge.serviceLayer(Tag, live)
    return Object.assign(Tag, { calls, layer })
  }

declare const Sealed: unique symbol

/** One state of a machine: the work or wait it declares, and where every fact leads. */
export interface State<S extends Tagged, Signal extends Tagged, Next extends Tagged, R> {
  readonly [Sealed]: {
    readonly state: S
    readonly signal: Signal
    readonly next: Next
    readonly needs: R
  }
}

type AnyState = State<Tagged, never, Tagged, object> | State<Tagged, Tagged, Tagged, object>

type Parts<T> = T extends {
  readonly [Sealed]: infer P extends {
    readonly state: Tagged
    readonly signal: Tagged
    readonly next: Tagged
    readonly needs: object
  }
} ? P
  : never

type Known<States, Outcome> = { readonly [K in keyof States]: Parts<States[K]>['state'] }[keyof States] | Outcome

type BadNameKeys<States> = {
  readonly [K in keyof States]: TagOf<Parts<States[K]>['state']> extends K ? never : K
}[keyof States]

type WrongNameGuard<States> = [BadNameKeys<States>] extends [never] ? object
  : {
    readonly 'a state is filed under the wrong name': {
      readonly [K in BadNameKeys<States>]: Parts<States[K]>['state']
    }
  }

type MissingTargets<States, Outcome, K extends keyof States> = Exclude<
  Parts<States[K]>['next'],
  Known<States, Outcome>
>

type MissingTargetTags<States, Outcome, K extends keyof States> = TagOf<MissingTargets<States, Outcome, K>>

type MissingTargetRefusalFor<States, Outcome, K extends keyof States> = [
  MissingTargetTags<States, Outcome, K>,
] extends [never] ? never
  : {
    readonly [
      Tag in MissingTargetTags<States, Outcome, K> as `the transition from state "${
        & K
        & string}" goes to an undeclared state or outcome "${Tag}"`
    ]: never
  }

type MissingTargetRefusal<States, Outcome> = {
  readonly [K in keyof States]: MissingTargetRefusalFor<States, Outcome, K>
}[keyof States]

type WholeGuard<States, Outcome> = [MissingTargetRefusal<States, Outcome>] extends [never] ? WrongNameGuard<States>
  : MissingTargetRefusal<States, Outcome> & WrongNameGuard<States>

type StartGuard<Start extends Tagged, Known> = [
  TagOf<Exclude<Start, Known>>,
] extends [never] ? LiveTagGuard<Start>
  :
    & {
      readonly [Tag in TagOf<Exclude<Start, Known>> as `start returns an undeclared state or outcome "${Tag}"`]: never
    }
    & LiveTagGuard<Start>

type FactOfTag<Facts, Tag extends string> = Facts extends TagRecord<Tag> ? Facts : never

type TagOfFacts<Facts> = Facts extends Readonly<Record<'_tag', infer Tag extends string>> ? Tag : never

type WideTagRefusal = {
  readonly 'a tag is widened to string; every handler key must be a literal tag': never
}

type TagGuard<Facts> = [Facts] extends [Tagged] ? string extends TagOfFacts<Facts> ? WideTagRefusal
  : object
  : { readonly 'every fact must carry a literal tag': never }

type Handlers<S extends Tagged, Facts> = {
  readonly [Tag in TagOfFacts<Facts>]: (state: S, fact: FactOfTag<Facts, Tag>) => Tagged
}

type HandlerReturn<Handler> = Handler extends (...args: never[]) => infer Next ? Next : never

type NextOf<On> = { readonly [K in keyof On]: HandlerReturn<On[K]> }[keyof On]

type AnyWorkflow = WorkflowBrand<Schema.Constraint, Schema.Constraint, Schema.Constraint> & {
  readonly decide: (...args: never[]) => object
}

type WorkflowTypes<W> = W extends {
  readonly decide: {
    readonly [WorkflowTypeId]: WorkflowSchemas<
      infer Command extends Schema.Constraint,
      infer Decision extends Schema.Constraint,
      infer Error extends Schema.Constraint
    >
  }
} ? {
    readonly command: Command['Type']
    readonly decision: Decision['Type']
    readonly error: Error['Type']
  }
  : never

type WorkFlowCommand<W> = WorkflowTypes<W>['command']

type WorkFacts<Decision, Error, Failure> = Decision | Error | Failure | Undecodable | TimedOut

type IsAny<T> = 0 extends 1 & T ? true : false
type IsUnknown<T> = IsAny<T> extends true ? false : Widened extends T ? true : false

type CallRefusal<Reason extends string> = {
  readonly 'Machine.work run must return one service Call whose answer, failure and service are known': Reason
}

type FailureGuard<E> = IsAny<E> extends true ? CallRefusal<'the call failure is any'>
  : IsUnknown<E> extends true ? CallRefusal<'the call failure is unknown'>
  : [E] extends [never] ? object
  : [E] extends [Tagged] ? object
  : CallRefusal<'the call failure must be tagged'>

type ServiceGuard<R> = IsAny<R> extends true ? CallRefusal<'the call service is any'>
  : IsUnknown<R> extends true ? CallRefusal<'the call service is unknown'>
  : object

type CallPartsGuard<
  ReturnedAnswer,
  Failure,
  R,
  Answer extends TaggedSchema,
> = IsAny<ReturnedAnswer> extends true ? CallRefusal<'the call answer is any'>
  : IsUnknown<ReturnedAnswer> extends true ? CallRefusal<'the call answer is unknown'>
  : [ReturnedAnswer] extends [Schema.Codec.Encoded<Answer>] ? FailureGuard<Failure> & ServiceGuard<R>
  : CallRefusal<'the call answer does not match the answer schema'>

type WorkGuard<W extends AnyWorkflow, Failure> = TagGuard<
  WorkFacts<WorkflowTypes<W>['decision'], WorkflowTypes<W>['error'], Failure>
>

type TagsOf<Facts> = Facts extends Readonly<Record<'_tag', infer Tag extends string>> ? Tag : never

type CollidingWorkflowTags<W extends AnyWorkflow> =
  | Extract<
    TagsOf<WorkflowTypes<W>['decision']>,
    TagsOf<WorkflowTypes<W>['error']> | 'Undecodable' | 'TimedOut'
  >
  | Extract<TagsOf<WorkflowTypes<W>['error']>, 'Undecodable' | 'TimedOut'>

type CollidingFailureTags<W extends AnyWorkflow, Failure> =
  | Extract<TagsOf<WorkflowTypes<W>['decision']> | TagsOf<WorkflowTypes<W>['error']>, TagsOf<Failure>>
  | Extract<TagsOf<Failure>, 'Undecodable' | 'TimedOut'>

type WorkCollisionGuard<W extends AnyWorkflow> = [CollidingWorkflowTags<W>] extends [never] ? object
  : { readonly 'a handler tag is shared by two different facts': CollidingWorkflowTags<W> }

type WorkFailureCollisionGuard<W extends AnyWorkflow, Failure> = [CollidingFailureTags<W, Failure>] extends [never]
  ? object
  : { readonly 'a handler tag is shared by two different facts': CollidingFailureTags<W, Failure> }

declare const FailureFallback: unique symbol
type AnyTaggedFailure = Tagged & { readonly [FailureFallback]?: never }
type WorkFailure<Failure> = IsAny<Failure> extends true ? Failure
  : typeof FailureFallback extends keyof Failure ? never
  : Failure

type WorkStateSchemaGuard<State extends Tagged> = LiveTagGuard<State>

type WorkOptions<
  S extends Tagged,
  Answer extends TaggedSchema,
  W extends AnyWorkflow,
  ReturnedAnswer,
  Failure,
  R,
  On extends object,
> =
  & {
    readonly run: (state: S) => Call<ReturnedAnswer, Failure, R>
    readonly answer: Answer
    readonly within: (state: S) => Duration.Input
    readonly decide: {
      readonly workflow: W
      readonly command: (state: S, answer: Answer['Type']) => WorkFlowCommand<W>
    }
    readonly on:
      & On
      & Handlers<
        S,
        WorkFacts<WorkflowTypes<W>['decision'], WorkflowTypes<W>['error'], WorkFailure<Failure>>
      >
  }
  & WorkGuard<W, WorkFailure<Failure>>
  & WorkFailureCollisionGuard<W, WorkFailure<Failure>>
  & AnswerTagGuard<Answer>
  & CallPartsGuard<ReturnedAnswer, WorkFailure<Failure>, R, Answer>

type WorkState<S extends Tagged, R, On extends object> = State<
  S,
  never,
  Extract<NextOf<On>, Tagged>,
  R
>

type Work = {
  <
    S extends Tagged,
    Answer extends TaggedSchema,
    W extends AnyWorkflow & WorkCollisionGuard<W>,
    ReturnedAnswer = Answer['Type'],
    Failure = AnyTaggedFailure,
    R = object,
    const On extends object = object,
  >(
    state: Schema.Schema<S> & WorkStateSchemaGuard<S>,
    options: WorkOptions<S, Answer, W, ReturnedAnswer, Failure, R, On>,
  ): WorkState<S, R, On>
  <
    S extends Tagged,
    Answer extends TaggedSchema,
    W extends AnyWorkflow & WorkCollisionGuard<W>,
    ReturnedAnswer = Answer['Type'],
    Failure = AnyTaggedFailure,
    R = object,
    const On extends object = object,
  >(
    options: WorkOptions<S, Answer, W, ReturnedAnswer, Failure, R, On>,
  ): (state: Schema.Schema<S> & WorkStateSchemaGuard<S>) => WorkState<S, R, On>
}

/**
 * Work a state does outside the machine. `run` returns one opaque service
 * call; `answer` decodes its answer, `decide` maps that answer to a workflow
 * command and runs the workflow, and `within` is how long the state may wait.
 * `on` answers every decision tag, every decision error tag, every failure
 * tag, `Undecodable` and `TimedOut`.
 */
export const work: Work = dual(2, <
  S extends Tagged,
  Answer extends TaggedSchema,
  W extends AnyWorkflow,
  ReturnedAnswer = Answer['Type'],
  Failure = AnyTaggedFailure,
  R = object,
  const On extends object = object,
>(
  _state: Schema.Schema<S> & WorkStateSchemaGuard<S>,
  options: WorkOptions<S, Answer, W, ReturnedAnswer, Failure, R, On>,
): WorkState<S, R, On> =>
  bridge.workState({
    run: options.run,
    answer: options.answer,
    within: options.within,
    decide: options.decide,
    on: options.on,
  }))

type WaitOptions<S extends Tagged, Signals extends ReadonlyArray<SingleTaggedSchema>, On extends object> = {
  readonly signals: Signals & SignalsTagGuard<Signals>
  readonly within: (state: S) => Duration.Input
  readonly on: On & Handlers<S, Signals[number]['Type'] | TimedOut>
}

type SignalsTagGuard<Signals extends ReadonlyArray<SingleTaggedSchema>> = [Signals[number]] extends [never] ? object
  : LiveTagGuard<Signals[number]['Type']>

type WaitState<S extends Tagged, Signal extends Tagged, On extends object> = State<
  S,
  Signal,
  Extract<NextOf<On>, Tagged>,
  never
>

type Wait = {
  <
    S extends Tagged,
    const Signals extends ReadonlyArray<SingleTaggedSchema>,
    const On extends object = object,
  >(
    state: Schema.Schema<S> & WorkStateSchemaGuard<S>,
    options: WaitOptions<S, Signals, On>,
  ): WaitState<S, Signals[number]['Type'], On>
  <
    S extends Tagged,
    const Signals extends ReadonlyArray<SingleTaggedSchema>,
    const On extends object = object,
  >(
    options: WaitOptions<S, Signals, On>,
  ): (state: Schema.Schema<S> & WorkStateSchemaGuard<S>) => WaitState<S, Signals[number]['Type'], On>
}

/**
 * A state that waits for one of `signals` or its deadline. `on` answers every
 * signal tag and `TimedOut`.
 */
export const wait: Wait = dual(2, <
  S extends Tagged,
  const Signals extends ReadonlyArray<SingleTaggedSchema>,
  const On extends object = object,
>(
  _state: Schema.Schema<S> & WorkStateSchemaGuard<S>,
  options: WaitOptions<S, Signals, On>,
): WaitState<S, Signals[number]['Type'], On> =>
  bridge.waitState({
    signals: options.signals,
    within: options.within,
    on: options.on,
  }))

/** A complete machine. Only {@link make} mints one. */
export interface Machine<Input, Outcome, Signal extends Tagged, R> {
  readonly [Sealed]: {
    readonly input: (input: Input) => Input
    readonly outcome: Outcome
    readonly signal: (signal: Signal) => Signal
    readonly needs: (r: R) => R
  }
}

type BuiltMachine<
  Input,
  Outcomes extends ReadonlyArray<SingleTaggedSchema>,
  States extends Readonly<Record<string, AnyState>>,
> = Machine<
  Input,
  Outcomes[number]['Type'],
  Parts<States[keyof States]>['signal'],
  Parts<States[keyof States]>['needs']
>

/**
 * Builds a machine once every state, every transition target and every outcome
 * is present. `run` accepts only the result of this function.
 */
type StateMapGuard<States> = string extends keyof States
  ? { readonly 'list every state key explicitly; a string record cannot prove a state is present': never }
  : object

export const make = <
  Input,
  const Outcomes extends ReadonlyArray<SingleTaggedSchema>,
  const States extends
    & Readonly<Record<string, AnyState>>
    & StateMapGuard<States>
    & WholeGuard<States, Outcomes[number]['Type']>,
  Start extends Tagged,
>(
  machine:
    & {
      readonly outcomes: Outcomes
      readonly states: States
      readonly start: (input: Input) => Start
    }
    & LiveTagGuard<Outcomes[number]['Type']>
    & StartGuard<Start, Known<NoInfer<States>, NoInfer<Outcomes>[number]['Type']>>,
): BuiltMachine<Input, Outcomes, States> =>
  bridge.makeMachine({
    outcomes: machine.outcomes,
    start: machine.start,
    states: machine.states,
  })

type Widened<A = unknown> = A

type LayerRefusal<Missing> = {
  readonly 'a service is missing; pass a layer that supplies it': Missing
}

type LayerNeedsRefusal<Needs> = {
  readonly 'the layer still needs services; supply them before running the machine': Needs
}

type LayerFailsRefusal<Failure> = {
  readonly 'the layer can fail; supply a layer that cannot fail': Failure
}

type LayerAnyRefusal = {
  readonly 'pass a layer that names its services; this layer is typed any': never
}

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false

type Supplies<Provided, Service> = true extends (Provided extends infer Member ? Same<Member, Service> : never) ? true
  : false

type MissingServices<Required, Provided> = Required extends infer Member
  ? Supplies<Provided, Member> extends true ? never : Member
  : never

type LayerGuard<L extends Layer.Layer<never, object, object>, Required> = IsAny<Required> extends true
  ? LayerRefusal<Required>
  : IsAny<Layer.Success<L>> extends true ? LayerAnyRefusal
  : IsAny<Layer.Error<L>> extends true ? LayerAnyRefusal
  : IsAny<Layer.Services<L>> extends true ? LayerAnyRefusal
  : [Layer.Error<L>] extends [never]
    ? [Layer.Services<L>] extends [never] ? [MissingServices<Required, Layer.Success<L>>] extends [never] ? object
      : LayerRefusal<MissingServices<Required, Layer.Success<L>>>
    : LayerNeedsRefusal<Layer.Services<L>>
  : LayerFailsRefusal<Layer.Error<L>>

type LayerAnyGuard<L extends Layer.Layer<never, object, object>> = IsAny<Layer.Success<L>> extends true
  ? LayerAnyRefusal
  : IsAny<Layer.Error<L>> extends true ? LayerAnyRefusal
  : IsAny<Layer.Services<L>> extends true ? LayerAnyRefusal
  : object

/**
 * Runs a machine to its outcome. `signals` feeds states declared with `wait`,
 * and `layer` supplies every service the machine's work needs, so the returned
 * Effect has no requirement or error of its own.
 */
type InputGuard<Input> = [Widened] extends [Input]
  ? { readonly 'the machine input is widened; name it in Machine.make start': never }
  : object

type SignalGuard<Signal extends Tagged> = string extends TagOfFacts<Signal>
  ? { readonly 'the machine signals are widened; name every wait signal kind': never }
  : object

type RunOptions<
  Input,
  Signal extends Tagged,
  R,
  L extends Layer.Layer<never, object, object>,
> =
  & {
    readonly input: Input
    readonly signals: Stream.Stream<Signal, never, never>
    readonly layer: L & LayerGuard<L, R>
  }
  & InputGuard<Input>
  & SignalGuard<Signal>

type SignalFits<Signals extends Stream.Stream<Tagged, never, never>, Signal extends Tagged> = [
  Signals,
] extends [Stream.Stream<Signal, never, never>] ? object
  : { readonly 'the signal stream does not carry the machine signals': never }

type CurriedRunOptions<
  Input,
  Signals extends Stream.Stream<Tagged, never, never>,
  L extends Layer.Layer<never, object, object>,
> = {
  readonly input: Input
  readonly signals: Signals
  readonly layer: L & LayerAnyGuard<L>
} & InputGuard<Input>

type Run = {
  <
    Input,
    Signals extends Stream.Stream<Tagged, never, never>,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    options: CurriedRunOptions<Input, Signals, L>,
  ): <
    Outcome,
    Signal extends Tagged,
    R,
  >(
    machine: Machine<Input, Outcome, Signal, R> & LayerGuard<L, R> & SignalFits<Signals, Signal>,
  ) => Effect.Effect<Outcome, never, never>
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    options: RunOptions<Input, Signal, R, L>,
  ): (machine: Machine<Input, Outcome, Signal, R>) => Effect.Effect<Outcome, never, never>
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    machine: Machine<Input, Outcome, Signal, R>,
    options: RunOptions<Input, Signal, R, L>,
  ): Effect.Effect<Outcome, never, never>
}

export const run: Run = dual(
  2,
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    machine: Machine<Input, Outcome, Signal, R>,
    options: RunOptions<Input, Signal, R, L>,
  ): Effect.Effect<Outcome, never, never> => bridge.runMachine(machine, options),
)
