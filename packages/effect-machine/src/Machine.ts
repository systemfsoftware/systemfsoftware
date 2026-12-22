import { Effect, type Stream } from 'effect'
import { run as runMachine } from './internal/runtime.js'
import type { AnyPort, Command, CommandOf, FactOf, NeedsOf, Tagged, TaggedSchema } from './Port.js'
import type { CheckpointRefused, RevisionConflict, Store, StoreUnavailable } from './Store.js'

export type {
  Command,
  Performs,
  Port,
  PortDeclaration,
  ReadOnlyClass,
  ReadOnlyService,
  ReadPort,
  Tagged,
  TaggedSchema,
  TimerPort,
  WritePort,
} from './Port.js'
export { read, ReadOnly, timer, write } from './Port.js'

/** Go on in `state` while `commands` run. */
export interface Next<State, Commands> {
  readonly state: State
  readonly commands: readonly [Commands, ...ReadonlyArray<Commands>]
}

/** Stop with `outcome`. */
export interface Done<Outcome> {
  readonly outcome: Outcome
}

export type Step<State, Commands, Outcome> = Next<State, Commands> | Done<Outcome>

/**
 * Go on in `state` while `commands` run. A command that is already running and is asked for again keeps running, and
 * one that is not asked for again is stopped.
 */
export const next = <State, Commands extends readonly [Command, ...ReadonlyArray<Command>]>(
  step: { readonly state: State; readonly commands: Commands },
): Next<State, Commands[number]> => step

/** Stop everything that is running and finish with `outcome`. */
export const done = <Outcome>(outcome: Outcome): Done<Outcome> => ({ outcome })

export interface Spec<
  State extends TaggedSchema,
  Outcome extends TaggedSchema,
  Ports extends ReadonlyArray<AnyPort>,
  Event extends Tagged,
  R,
> {
  /** Names this run. The store keeps one saved step for each id, and a finished id answers without running again. */
  readonly id: string
  /** Raise this when `state`, `outcome` or `ports` change shape. A step saved by another version is refused. */
  readonly version: number
  readonly state: State
  readonly outcome: Outcome
  readonly ports: Ports
  /** Facts from outside, such as a cancellation. */
  readonly events?: Stream.Stream<Event, never, R>
  /** The first step, used only when nothing is saved for `id`. */
  readonly start: Next<State['Type'], CommandOf<Ports[number]>>
  /** Turns the current state and one fact into the next step. Every result, timer and event arrives here. */
  readonly decide: (
    state: State['Type'],
    fact: FactOf<Ports[number]> | Event,
    now: number,
  ) => Step<State['Type'], CommandOf<Ports[number]>, Outcome['Type']>
}

/**
 * Runs a machine to its outcome. Each step is saved before its commands start. If the process dies, running the same
 * `id` again carries on from the last saved step and repeats an unfinished write with the same key.
 */
export const run = <
  State extends TaggedSchema,
  Outcome extends TaggedSchema,
  const Ports extends ReadonlyArray<AnyPort>,
  Event extends Tagged = never,
  R = never,
>(
  spec: Spec<State, Outcome, Ports, Event, R>,
): Effect.Effect<
  Outcome['Type'],
  RevisionConflict | StoreUnavailable | CheckpointRefused,
  Store | NeedsOf<Ports[number]> | R
> => Effect.scoped(runMachine<State, Outcome, Ports[number], Event, R>(spec))
