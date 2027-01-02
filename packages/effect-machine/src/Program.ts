import type * as HttpServer from 'effect/http/HttpServer'
import * as Layer from 'effect/Layer'
import type * as Types from 'effect/Types'
import type { AnyPart, CommandIn, ServicesIn } from './Domain.js'
import { background, logged } from './internal/program.js'
import type { Assembled, ReflectedDomain, ReflectedRun } from './internal/program.js'
import type { Machine } from './Machine.js'
import type * as Store from './Store.js'
import type { Leftover, Tagged, TagOf } from './TaggedData.js'

const ProgramTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Program')
const InsideTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Program/Inside')
const RunTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Program/Run')

/**
 * A whole program. It is no Effect and no Layer: only a host starts it, `Program.layer` or `Web.serve`.
 * `Unopened` are the commands that nothing can send yet, `Needs` the services it asks for, and `Running` the names of
 * the machines that run for as long as it does.
 */
export interface Program<D extends AnyPart, Unopened, Needs, Running> {
  readonly [ProgramTypeId]: {
    readonly domain: Types.Covariant<D>
    readonly unopened: Types.Covariant<Unopened>
    readonly needs: Types.Covariant<Needs>
    readonly running: Types.Covariant<Running>
  }
  /** @internal */
  readonly [InsideTypeId]: Assembled
}

/** A machine that runs for as long as the program does, and what it starts from. */
export interface Run<Needs> {
  readonly [RunTypeId]: Types.Covariant<Needs>
}

type Refused<Message extends string, What> = [What] extends [never] ? object : { readonly [Key in Message]: What }

/** Runs a machine for as long as the program does. A machine that can end, or that waits for a signal, is refused. */
export function run<Input, Outcome, Signal extends Tagged, Needs>(
  options: {
    readonly machine:
      & Machine<Input, Outcome, Signal, Needs>
      & Refused<'this machine can end; give it no outcomes, so that it runs as long as the program', Outcome>
      & Refused<'this machine waits for a signal, and nothing in a program sends one', Signal>
    readonly input: NoInfer<Input>
  },
): Run<Needs>
export function run({ input, machine }: ReflectedRun): object {
  return { machine, input }
}

type OnlyDomain<Given extends AnyPart> = Given extends { readonly reactionsTo: object } ? object
  : { readonly 'is a part and not a domain; give it to Domain.make': Given['name'] }

type Runs = Readonly<Record<string, Run<object>>>

type NeedsOf<Running> = {
  readonly [Name in keyof Running]: Running[Name] extends Run<infer Needs> ? Needs : never
}[keyof Running]

type Empty<D, Running> = [D | keyof Running] extends [never]
  ? { readonly 'this program does nothing; give it a domain or a machine that runs': never }
  : object

type NeedsOfDomain<D extends AnyPart> = [D] extends [never] ? never : Store.Store | ServicesIn<D>

/**
 * Puts a whole program together, without saying where it runs: one domain, machines that run for as long as it does, or
 * both. Join several domains with `Domain.make`, which also says what each hears from the others.
 */
export function make<D extends AnyPart = never, const Running extends Runs = Record<never, never>>(
  parts: { readonly domain?: D & OnlyDomain<D>; readonly runs?: Running } & Empty<NoInfer<D>, NoInfer<Running>>,
): Program<D, TagOf<CommandIn<D>>, NeedsOfDomain<D> | NeedsOf<Running>, keyof Running>
export function make(
  { domain, runs = {} }: {
    readonly domain?: ReflectedDomain
    readonly runs?: Readonly<Record<string, ReflectedRun>>
  },
): object {
  const assembled: Assembled = { domain, running: runs, web: undefined }
  return { [InsideTypeId]: assembled }
}

export type Fits<Needs, Gives> =
  & Refused<'no layer gives this service', Exclude<Needs, Gives>>
  & Refused<'nothing asks for this service; remove its layer', Exclude<Gives, Needs>>

type Whole<Unopened> = Leftover<Unopened & string, 'has no door; open one, or stop asking it'>

/**
 * A program as a process: `BunRuntime.runMain(Layer.launch(Program.layer({ program, uses })))`. It runs the machines, delivers
 * what is due, and listens when the program has doors. What stops by a bug is reported and starts again.
 */
export function layer<D extends AnyPart, Unopened, Needs, Running, Gives, Fails>(
  options: {
    readonly program: Program<D, Unopened, Needs, Running> & Whole<NoInfer<Unopened>>
    readonly uses: Layer.Layer<Gives, Fails> & Fits<NoInfer<Needs>, NoInfer<Gives>>
  },
): Layer.Layer<never, Fails>
export function layer({ program, uses }: {
  readonly program: { readonly [InsideTypeId]: Assembled }
  readonly uses: Layer.Layer<Store.Store | HttpServer.HttpServer, Tagged>
}) {
  const { [InsideTypeId]: assembled } = program
  return Layer.merge(background<Store.Store>(assembled), assembled.web?.listening ?? Layer.empty).pipe(
    Layer.provide(Layer.merge(logged, uses)),
  )
}

// The ways in and the hosts of this package read what is inside a program; nothing else has a use for it.
export { InsideTypeId }

export type { Empty, NeedsOf, NeedsOfDomain, OnlyDomain, ProgramTypeId, Refused, Runs, RunTypeId, Whole }
