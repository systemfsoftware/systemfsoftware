import type * as Brand from 'effect/Brand'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import type * as Types from 'effect/Types'
import { HandlingTypeId } from './Handling.js'
import type { Answer, Handled } from './Handling.js'
import { answersOf, handlerOf } from './internal/answers.js'
import { Hearing } from './internal/hearing.js'
import { oneTagOf, refuseSharedTag } from './internal/tagged-data.js'
import { OutlineTypeId } from './Keeping.js'
import type { Outline } from './Keeping.js'
import { PartTypeId } from './Part.js'
import type { Part, SchemaOf } from './Part.js'
import { IllegalStage, NoFacts } from './Process.schema.js'
import type {
  AnswerOf,
  DataOf,
  Leftover,
  Named,
  OneTag,
  StateSchema,
  Tagged,
  TaggedSchema,
  TagOf,
} from './TaggedData.js'

export { IllegalStage } from './Process.schema.js'

export type FactsSchema = Schema.Constraint & {
  readonly Type: object
  readonly DecodingServices: never
  readonly EncodingServices: never
}

export interface Stage<S extends StateSchema, Facts extends FactsSchema> {
  readonly schema: S
  readonly facts: Facts
  readonly needs: <Needed extends FactsSchema>(facts: Needed) => Stage<S, Needed>
}

type AnyStage = Stage<StateSchema, FactsSchema>
type StageTag<S extends AnyStage> = TagOf<S['schema']['Type']>
type FactsOf<S extends AnyStage> = S['facts']['Type']

export type Of<S extends AnyStage> = S extends AnyStage ? S['schema']['Rebuild']['Type'] & Brand.Brand<'Process.stage'>
  : never

const stageOf = <S extends StateSchema, Facts extends FactsSchema>(
  { facts, schema }: { readonly schema: S; readonly facts: Facts },
): Stage<S, Facts> => ({ schema, facts, needs: (needed) => stageOf({ schema, facts: needed }) })

export const stage = <S extends StateSchema>(schema: S & OneTag<S>): Stage<S, typeof NoFacts> => {
  oneTagOf(schema)
  return stageOf<S, typeof NoFacts>({ schema, facts: NoFacts })
}

type Stages = readonly [AnyStage, ...ReadonlyArray<AnyStage>]

type InputOf<Previous, Left extends ReadonlyArray<AnyStage>, Tag> = Left extends readonly [
  infer Next extends AnyStage,
  ...infer Rest extends ReadonlyArray<AnyStage>,
] ? StageTag<Next> extends Tag ? Previous : InputOf<Of<Next>, Rest, Tag>
  : never

type LastOf<All extends ReadonlyArray<AnyStage>> = All extends readonly [
  ...ReadonlyArray<AnyStage>,
  infer Last extends AnyStage,
] ? Of<Last>
  : never

type NeedingFacts<S extends AnyStage> = S extends AnyStage ? [keyof FactsOf<S>] extends [never] ? never : S : never

type StepTable<Command, All extends Stages, Refusal> = {
  readonly [S in All[number] as StageTag<S>]: (
    input: InputOf<Command, All, StageTag<S>>,
    facts: FactsOf<S>,
  ) => Result.Result<DataOf<S['schema']>, Refusal>
}

type Top<A = unknown> = A

type GatherTable<Command, All extends Stages> = {
  readonly [S in NeedingFacts<All[number]> as StageTag<S>]: (
    input: InputOf<Command, All, StageTag<S>>,
  ) => Effect.Effect<FactsOf<S>, Tagged, Top>
}

type RefusalsIn<Steps> = {
  [Tag in keyof Steps]: AnswerOf<Steps[Tag]> extends Result.Result<object, infer Refusal> ? Refusal : never
}[keyof Steps]
type FailuresIn<Gathers> = {
  [Tag in keyof Gathers]: AnswerOf<Gathers[Tag]> extends Effect.Effect<object, infer Failure, Top> ? Failure : never
}[keyof Gathers]
type ServicesIn<Gathers> = {
  [Tag in keyof Gathers]: AnswerOf<Gathers[Tag]> extends Effect.Effect<object, Tagged, infer Services> ? Services
    : never
}[keyof Gathers]
type EventsIn<Emit> = AnswerOf<Emit> extends ReadonlyArray<infer Event> ? Event : never

type FactsTaken<Step> = Step extends (input: never, facts: infer Taken, ...rest: never) => object
  ? keyof NonNullable<Taken>
  : never

type IgnoredFacts<Steps, Needing extends AnyStage> = Needing extends AnyStage
  ? StageTag<Needing> extends keyof Steps
    ? `${StageTag<Needing>}.${Exclude<keyof FactsOf<Needing>, FactsTaken<Steps[StageTag<Needing>]>> & string}`
  : never
  : never

export interface Done<Last, Event> {
  readonly stage: Last
  readonly events: ReadonlyArray<Event>
}

export interface Following<Last, NextLast, Event, Failure, Services, Refusal> {
  readonly [PartTypeId]: Types.Covariant<Readonly<Record<string, Refusal>>>
  readonly [OutlineTypeId]: Outline
  readonly name: string
  readonly events: ReadonlyArray<SchemaOf<Event>>
  readonly errors: ReadonlyArray<SchemaOf<Refusal>>
  readonly run: (last: Last) => Effect.Effect<Done<NextLast, Event>, Failure, Services>
}

type FaultOf<Failure, Refusal> = Exclude<Failure, Failure & Refusal>

export interface Process<Command, Last, Event, Failure, Services, Refusal>
  extends Part<Command, Event, { readonly [Tag in TagOf<Command>]: Refusal }, FaultOf<Failure, Refusal>, Services>
{
  readonly errors: ReadonlyArray<SchemaOf<Refusal>>
  readonly run: (command: Command) => Effect.Effect<Done<Last, Event>, Failure, Services>
  readonly andThen: <NextLast, NextEvent extends Tagged, NextFailure, NextServices, NextRefusal extends Tagged>(
    next: Following<Last, NextLast, NextEvent, NextFailure, NextServices, NextRefusal>,
  ) => Process<
    Command,
    NextLast,
    Event | NextEvent,
    Failure | NextFailure,
    Services | NextServices,
    Refusal | NextRefusal
  >
}

export interface Shape<
  Command extends TaggedSchema,
  All extends Stages,
  Events extends ReadonlyArray<TaggedSchema>,
  Errors extends ReadonlyArray<TaggedSchema>,
> {
  readonly name: string
  readonly command: Command
  readonly stages: All
  readonly events: Events
  readonly errors: Errors
}

export interface Gathering<Command, All extends Stages, Event, Refusal, StepRefusal> {
  readonly gather: <Gathers extends GatherTable<Command, All>>(
    gathers:
      & Gathers
      & Leftover<Exclude<keyof Gathers, StageTag<NeedingFacts<All[number]>>>, 'needs no facts; stop gathering them'>
      & Leftover<
        Exclude<TagOf<Refusal>, TagOf<StepRefusal | FailuresIn<Gathers>>>,
        'is a declared error that no step or gathering answers with; return it or remove it'
      >,
  ) => Process<
    Command,
    LastOf<All>,
    Event,
    StepRefusal | FailuresIn<Gathers> | IllegalStage,
    ServicesIn<Gathers>,
    Named<StepRefusal | FailuresIn<Gathers>, TagOf<Refusal>>
  >
}

export interface Emitting<Command, All extends Stages, Event, Refusal, StepRefusal> {
  readonly emits: <Emit extends (last: LastOf<All>) => ReadonlyArray<Event>>(
    emit:
      & Emit
      & Leftover<
        Exclude<TagOf<Event>, TagOf<EventsIn<Emit>>>,
        'is a declared event that never happens; emit it or remove it'
      >,
  ) => Gathering<Command, All, EventsIn<Emit>, Refusal, StepRefusal>
}

export interface Declared<Command, All extends Stages, Event, Refusal> {
  readonly steps: <Steps extends StepTable<Command, All, Refusal>>(
    steps:
      & Steps
      & Leftover<Exclude<keyof Steps, StageTag<All[number]>>, 'is not a stage of this process'>
      & Leftover<
        IgnoredFacts<Steps, NeedingFacts<All[number]>>,
        'is a fact its step never takes; take it or stop needing it'
      >,
  ) => Emitting<Command, All, Event, Refusal, RefusalsIn<Steps>>
}

interface ReflectedShape {
  readonly name: string
  readonly command: TaggedSchema
  readonly stages: ReadonlyArray<AnyStage>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ReadonlyArray<TaggedSchema>
}
type ReflectedStep = (input: Tagged, facts: object) => Result.Result<object, Tagged>
type ReflectedSteps = Readonly<Record<string, ReflectedStep>>
type ReflectedEmit = (last: Tagged) => ReadonlyArray<Tagged>
type ReflectedGathers = Readonly<Record<string, (input: Tagged) => Effect.Effect<object, Tagged>>>

const processOf = <
  Command extends Tagged,
  Last,
  Event extends Tagged,
  Failure,
  Services,
  Refusal extends Tagged,
>(
  { commands, errors, events, hears, name, run }: {
    readonly name: string
    readonly hears: Outline['hears']
    readonly commands: ReadonlyArray<SchemaOf<Command>>
    readonly events: ReadonlyArray<SchemaOf<Event>>
    readonly errors: ReadonlyArray<SchemaOf<Refusal>>
    readonly run: (command: Command) => Effect.Effect<Done<Last, Event>, Failure, Services>
  },
): Process<Command, Last, Event, Failure, Services, Refusal> => {
  const answers = answersOf({ errors, events })
  const declared = Schema.is(Schema.Union(errors))
  const isRefusal = (failure: Failure): failure is Failure & Refusal => declared(failure)
  const settled = (command: Command): Effect.Effect<Handled, FaultOf<Failure, Refusal>, Services> =>
    run(command).pipe(
      Effect.map(({ events: happened }): Answer => ({ _tag: 'Accepted', events: happened })),
      Effect.catchIf(isRefusal, (refusal) => Effect.succeed<Answer>({ _tag: 'Refused', refusal })),
      Effect.map((answer) => ({ answer, writes: [] })),
    )
  return {
    [PartTypeId]: (refusals: never) => refusals,
    [OutlineTypeId]: { keeps: [], commands, events, errors, hears },
    [HandlingTypeId]: handlerOf({ commands, handle: (command) => ({ answers, run: () => settled(command) }) }),
    name,
    commands,
    events,
    errors,
    run,
    andThen: <NextLast, NextEvent extends Tagged, NextFailure, NextServices, NextRefusal extends Tagged>(
      next: Following<Last, NextLast, NextEvent, NextFailure, NextServices, NextRefusal>,
    ) =>
      processOf<
        Command,
        NextLast,
        Event | NextEvent,
        Failure | NextFailure,
        Services | NextServices,
        Refusal | NextRefusal
      >({
        name: `${name}, then ${next.name}`,
        hears: [...hears, ...next[OutlineTypeId].hears],
        commands,
        events: [...new Set([...events, ...next.events])],
        errors: [...new Set([...errors, ...next.errors])],
        run: (command) =>
          run(command).pipe(
            Effect.flatMap(({ events: happened, stage: last }) =>
              next.run(last).pipe(
                Effect.map((done) => ({ stage: done.stage, events: [...happened, ...done.events] })),
              )
            ),
          ),
      }),
  }
}

const advancerOf = ({ facts, name, schema }: AnyStage & { readonly name: string }) => {
  const tag = oneTagOf(schema)
  const illegal = (message: string) => IllegalStage.make({ process: name, stage: tag, issue: message })
  const readFacts = Schema.decodeUnknownResult(Schema.toType(facts))
  const reach = Schema.decodeUnknownResult(Schema.toType(Schema.brand('Process.stage')(schema)))
  return ({ gathers, steps }: { readonly gathers: ReflectedGathers; readonly steps: ReflectedSteps }) => {
    const step = steps[tag] ?? (() => Result.fail(illegal('it has no step')))
    return (input: Tagged) =>
      (gathers[tag]?.(input).pipe(
        Effect.flatMap((gathered) =>
          Effect.flatMap(Hearing, ({ hear }) => hear({ stage: schema, input, facts: gathered }))
        ),
      ) ?? Effect.succeed({})).pipe(
        Effect.flatMap((gathered) =>
          Effect.fromResult(
            readFacts(gathered).pipe(
              Result.mapError(({ message }) => illegal(`a gathered fact is wrong: ${message}`)),
              Result.flatMap((known) => step(input, known)),
              Result.flatMap((data) =>
                reach({ ...data, _tag: tag }).pipe(Result.mapError(({ message }) => illegal(message)))
              ),
            ),
          )
        ),
      )
  }
}

export function make<
  const Command extends TaggedSchema,
  const All extends Stages,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ReadonlyArray<TaggedSchema>,
>(
  shape: Shape<Command, All, Events, Errors>,
): Declared<Command['Type'], All, Events[number]['Type'], Errors[number]['Type']>
export function make({ command: accepted, errors, events, name, stages }: ReflectedShape): object {
  const owner = `process "${name}"`
  refuseSharedTag({ owner, kind: 'stages', schemas: stages.map(({ schema }) => schema) })
  refuseSharedTag({ owner, kind: 'events', schemas: events })
  refuseSharedTag({ owner, kind: 'errors', schemas: errors })
  const advancers = stages.map((each) => advancerOf({ ...each, name }))

  return {
    steps: (steps: ReflectedSteps) => ({
      emits: (emit: ReflectedEmit) => ({
        gather: (gathers: ReflectedGathers) => {
          const advances = advancers.map((advancer) => advancer({ gathers, steps }))
          const start = (command: Tagged): Effect.Effect<Tagged, Tagged> => Effect.succeed(command)
          return processOf({
            name,
            hears: stages.filter(({ facts }) => facts !== NoFacts).map(({ facts, schema }) => ({
              stage: schema,
              facts,
            })),
            commands: [accepted],
            events,
            errors,
            run: (command: Tagged) =>
              advances.reduce((reached, advance) => Effect.flatMap(reached, advance), start(command)).pipe(
                Effect.map((last) => ({ stage: last, events: emit(last) })),
              ),
          })
        },
      }),
    }),
  }
}

export type {
  AnyStage,
  EventsIn,
  FactsOf,
  FactsTaken,
  FailuresIn,
  FaultOf,
  GatherTable,
  IgnoredFacts,
  InputOf,
  LastOf,
  NeedingFacts,
  NoFacts,
  RefusalsIn,
  ServicesIn,
  Stages,
  StageTag,
  StepTable,
  Top,
}
