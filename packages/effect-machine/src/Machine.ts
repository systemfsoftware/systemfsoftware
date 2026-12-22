import { Context, Layer } from 'effect'
import type { Duration, Effect, Schema, Stream } from 'effect'
import { dual } from 'effect/Function'
import { bridge } from './internal/vendor-bridge.js'

type TagRecord<Tag extends string> = Readonly<Record<'_tag', Tag>>

/** A value the machine can name by its tag. */
export type Tagged = TagRecord<string>

type TaggedSchema = Schema.Codec<Tagged, Tagged, never, never>

const TimedOutTag: TagRecord<'TimedOut'> = { _tag: 'TimedOut' }

/** A state's own time ran out, and when. */
export type TimedOut = typeof TimedOutTag & { readonly at: number }

const UndecodableTag: TagRecord<'Undecodable'> = { _tag: 'Undecodable' }

/** The work answered with a value the answer schema could not decode. */
export type Undecodable = typeof UndecodableTag & { readonly message: string }

type TagOf<T> = T extends Readonly<Record<'_tag', infer Tag extends string>> ? Tag : never

class InsideMachine
  extends Context.Service<InsideMachine, true>()('@systemfsoftware/effect-machine/Machine/InsideMachine')
{}

type Method<A = unknown, E = unknown> = (...args: ReadonlyArray<never>) => Effect.Effect<A, E>

type OnlyInside<Shape> = {
  readonly [K in keyof Shape]: Shape[K] extends (...args: infer Args) => Effect.Effect<infer A, infer E>
    ? (...args: Args) => Effect.Effect<A, E, InsideMachine>
    : never
}

/**
 * A service whose methods can run only inside a machine. Declare it as a class
 * that extends `Machine.Service<Self, Shape>()('id')`, and give the machine
 * `Self.layer(live)` as its layer.
 */
export const Service =
  <Self, Shape extends { readonly [K in keyof Shape]: Method }>() => <const Id extends string>(id: Id) => {
    const Tag = Context.Service<Self, OnlyInside<Shape>>()(id)
    const layer = (live: Shape): Layer.Layer<Self> => Layer.succeed(Tag, bridge.wrapService(live, InsideMachine))
    return Object.assign(Tag, { layer })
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

type Whole<States, Outcome> = {
  readonly [K in keyof States]: TagOf<Parts<States[K]>['state']> extends K
    ? [Parts<States[K]>['next']] extends [Known<States, Outcome>] ? States[K]
    : {
      readonly 'goes to a state or outcome that does not exist': Exclude<
        Parts<States[K]>['next'],
        Known<States, Outcome>
      >
    }
    : { readonly 'is filed under the wrong name': Parts<States[K]>['state'] }
}

type FactOfTag<Facts extends Tagged, Tag extends string> = Facts extends TagRecord<Tag> ? Facts : never

type Handlers<S extends Tagged, Facts extends Tagged> = {
  readonly [Tag in Facts['_tag']]: (state: S, fact: FactOfTag<Facts, Tag>) => Tagged
}

type HandlerReturn<Handler> = Handler extends (...args: never[]) => infer Next ? Next : never

type NextOf<On> = { readonly [K in keyof On]: HandlerReturn<On[K]> }[keyof On]

type WorkFacts<Answer extends Tagged, Failure extends Tagged> = Answer | Failure | Undecodable | TimedOut

type WorkOptions<
  S extends Tagged,
  Answer extends TaggedSchema,
  Failure extends Tagged,
  R,
  On extends object,
> = {
  readonly run: (state: S) => Effect.Effect<Schema.Codec.Encoded<Answer>, Failure, R>
  readonly answer: Answer
  readonly within: (state: S) => Duration.Input
  readonly on: On & Handlers<S, WorkFacts<Answer['Type'], Failure>>
}

type WorkState<S extends Tagged, R, On extends object> = State<
  S,
  never,
  Extract<NextOf<On>, Tagged>,
  Exclude<R, InsideMachine>
>

type Work = {
  <
    S extends Tagged,
    Answer extends TaggedSchema,
    Failure extends Tagged = never,
    R = never,
    const On extends object = object,
  >(
    state: Schema.Schema<S>,
    options: WorkOptions<S, Answer, Failure, R, On>,
  ): WorkState<S, R, On>
  <
    S extends Tagged,
    Answer extends TaggedSchema,
    Failure extends Tagged = never,
    R = never,
    const On extends object = object,
  >(
    options: WorkOptions<S, Answer, Failure, R, On>,
  ): (state: Schema.Schema<S>) => WorkState<S, R, On>
}

/**
 * Work a state does outside the machine. `run` answers with the value `answer`
 * decodes, and `within` is how long the state may wait. `on` answers every
 * decoded answer tag, every failure tag, `Undecodable` and `TimedOut`.
 */
export const work: Work = dual(2, <
  S extends Tagged,
  Answer extends TaggedSchema,
  Failure extends Tagged = never,
  R = never,
  const On extends object = object,
>(
  _state: Schema.Schema<S>,
  options: WorkOptions<S, Answer, Failure, R, On>,
): WorkState<S, R, On> =>
  bridge.workState({
    run: options.run,
    answer: options.answer,
    within: options.within,
    on: options.on,
  }))

type WaitOptions<S extends Tagged, Signals extends ReadonlyArray<TaggedSchema>, On extends object> = {
  readonly signals: Signals
  readonly within: (state: S) => Duration.Input
  readonly on: On & Handlers<S, Signals[number]['Type'] | TimedOut>
}

type WaitState<S extends Tagged, Signal extends Tagged, On extends object> = State<
  S,
  Signal,
  Extract<NextOf<On>, Tagged>,
  never
>

type Wait = {
  <
    S extends Tagged,
    const Signals extends ReadonlyArray<TaggedSchema>,
    const On extends object = object,
  >(
    state: Schema.Schema<S>,
    options: WaitOptions<S, Signals, On>,
  ): WaitState<S, Signals[number]['Type'], On>
  <
    S extends Tagged,
    const Signals extends ReadonlyArray<TaggedSchema>,
    const On extends object = object,
  >(
    options: WaitOptions<S, Signals, On>,
  ): (state: Schema.Schema<S>) => WaitState<S, Signals[number]['Type'], On>
}

/**
 * A state that waits for one of `signals` or its deadline. `on` answers every
 * signal tag and `TimedOut`.
 */
export const wait: Wait = dual(2, <
  S extends Tagged,
  const Signals extends ReadonlyArray<TaggedSchema>,
  const On extends object = object,
>(
  _state: Schema.Schema<S>,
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
    readonly input: Input
    readonly outcome: Outcome
    readonly signal: Signal
    readonly needs: (r: R) => R
  }
}

type BuiltMachine<
  Input,
  Outcomes extends ReadonlyArray<TaggedSchema>,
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
export const make = <
  Input,
  const Outcomes extends ReadonlyArray<TaggedSchema>,
  const States extends Readonly<Record<string, AnyState>>,
>(machine: {
  readonly outcomes: Outcomes
  readonly states: States & Whole<States, Outcomes[number]['Type']>
  readonly start: (input: Input) => Known<NoInfer<States>, NoInfer<Outcomes>[number]['Type']>
}): BuiltMachine<Input, Outcomes, States> =>
  bridge.makeMachine({
    outcomes: machine.outcomes,
    start: machine.start,
    states: machine.states,
  })

type IsAny<T> = 0 extends 1 & T ? true : false

type LayerRefusal<Required> = {
  readonly 'pass a layer that names its services': Required
}

type LayerGuard<L extends Layer.Layer<never, object, object>, Required> = IsAny<Required> extends true
  ? LayerRefusal<Required>
  : IsAny<Layer.Success<L>> extends true ? LayerRefusal<Required>
  : IsAny<Layer.Error<L>> extends true ? LayerRefusal<Required>
  : IsAny<Layer.Services<L>> extends true ? LayerRefusal<Required>
  : [Layer.Error<L>] extends [never]
    ? [Layer.Services<L>] extends [never] ? [Required] extends [Layer.Success<L>] ? object
      : LayerRefusal<Required>
    : LayerRefusal<Required>
  : LayerRefusal<Required>

/**
 * Runs a machine to its outcome. `signals` feeds states declared with `wait`,
 * and `layer` supplies every service the machine's work needs, so the returned
 * Effect has no requirement or error of its own.
 */
type RunOptions<
  Input,
  Signal extends Tagged,
  SignalR,
  R,
  L extends Layer.Layer<never, object, object>,
> = {
  readonly input: Input
  readonly signals: Stream.Stream<Signal, never, SignalR>
  readonly layer: L & LayerGuard<L, R | SignalR>
}

type Run = {
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    SignalR = never,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    options: RunOptions<Input, Signal, SignalR, R, L>,
  ): (machine: Machine<Input, Outcome, Signal, R>) => Effect.Effect<Outcome, never, never>
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    SignalR = never,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    machine: Machine<Input, Outcome, Signal, R>,
    options: RunOptions<Input, Signal, SignalR, R, L>,
  ): Effect.Effect<Outcome, never, never>
}

export const run: Run = dual(
  2,
  <
    Input,
    Outcome,
    Signal extends Tagged,
    R,
    SignalR = never,
    L extends Layer.Layer<never, object, object> = Layer.Layer<never, object, object>,
  >(
    machine: Machine<Input, Outcome, Signal, R>,
    options: RunOptions<Input, Signal, SignalR, R, L>,
  ): Effect.Effect<Outcome, never, never> => bridge.runMachine(machine, options, InsideMachine),
)
