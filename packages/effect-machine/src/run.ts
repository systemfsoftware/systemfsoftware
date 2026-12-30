import type { Effect, Layer, Stream } from 'effect'
import { dual } from 'effect/Function'
import { bridge } from './internal/vendor-bridge.js'
import type { IsAny, Machine, Tagged, TagOfFacts, Widened } from './Machine.js'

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

export type {
  CurriedRunOptions,
  InputGuard,
  LayerAnyGuard,
  LayerAnyRefusal,
  LayerFailsRefusal,
  LayerGuard,
  LayerNeedsRefusal,
  LayerRefusal,
  MissingServices,
  Run,
  RunOptions,
  Same,
  SignalFits,
  SignalGuard,
  Supplies,
}
