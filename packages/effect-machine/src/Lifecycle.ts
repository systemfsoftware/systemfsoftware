import * as Arr from 'effect/Array'
import type * as Brand from 'effect/Brand'
import * as HashMap from 'effect/HashMap'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { HandlingTypeId } from './Handling.js'
import { answersOf, handlerOf } from './internal/answers.js'
import { decidedOver } from './internal/decided.js'
import { oneTagOf, refuseSharedTag } from './internal/tagged-data.js'
import { KeepingTypeId, OutlineTypeId } from './Keeping.js'
import type { Keeping, Kept, Moment, Outline } from './Keeping.js'
import { IllegalState } from './Lifecycle.schema.js'
import { PartTypeId } from './Part.js'
import type { Part } from './Part.js'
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

export type { Keeping, KeepingTypeId, Kept, Moment } from './Keeping.js'
export { IllegalState } from './Lifecycle.schema.js'

export type {
  AnswerOf,
  DataOf,
  Leftover,
  Named,
  OneTag,
  StateSchema,
  Storable,
  Tagged,
  TaggedSchema,
  TagOf,
} from './TaggedData.js'

export interface State<S extends StateSchema> {
  readonly schema: S
  enter<const Events extends ReadonlyArray<Tagged>>(
    this: void,
    data: DataOf<S>,
    events: Events,
  ): Move<S, Events[number]>
}

type AnyState = State<StateSchema>
type TagOfState<S extends AnyState> = TagOf<S['schema']['Type']>
type StateNamed<S extends AnyState, Tag> = S extends AnyState ? TagOfState<S> extends Tag ? S : never : never

type Made<S extends StateSchema> = S['Rebuild']['Type'] & Brand.Brand<'Lifecycle.state'>

export type Of<S extends AnyState> = Made<S['schema']>

const ChangeTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Lifecycle/Change')

interface Change<Kind extends 'Move' | 'Stay', Event> {
  readonly [ChangeTypeId]: Kind
  readonly events: ReadonlyArray<Event>
}

export interface Move<S extends StateSchema, Event> extends Change<'Move', Event> {
  readonly state: Result.Result<Made<S>, Schema.SchemaError>
}

export interface Stay<Event> extends Change<'Stay', Event> {}

export const state = <S extends StateSchema>(schema: S & OneTag<S>): State<S> => {
  const tag = oneTagOf(schema)
  const make = Schema.decodeUnknownResult(Schema.toType(Schema.brand('Lifecycle.state')(schema)))
  return {
    schema,
    enter: (data, events) => ({ [ChangeTypeId]: 'Move', state: make({ ...data, _tag: tag }), events }),
  }
}

export const stay = <const Events extends ReadonlyArray<Tagged>>(...events: Events): Stay<Events[number]> => ({
  [ChangeTypeId]: 'Stay',
  events,
})

type MoveTable<States extends AnyState, Command> = {
  readonly [S in TagOfState<States>]: { readonly [C in TagOf<Command>]?: ReadonlyArray<States> }
}

type Target<Row, Command> = Command extends keyof Row
  ? Row[Command] extends ReadonlyArray<infer To extends AnyState> ? To : never
  : never

type MovesTo<S extends AnyState, Event> = S extends AnyState ? Move<S['schema'], Event> : never

type Table<States extends AnyState, Command, Event, Refusals, Moves extends MoveTable<States, Command>> = {
  readonly [S in TagOfState<States>]: {
    readonly [C in TagOf<Command>]: (
      state: Of<StateNamed<States, S>>,
      command: Named<Command, C>,
      moment: Moment,
    ) => MovesTo<Target<Moves[S], C>, Event> | Stay<Event> | Refusals[C & keyof Refusals]
  }
}

type AnswersTo<Cells, Command> = {
  [S in keyof Cells]: Command extends keyof Cells[S] ? AnswerOf<Cells[S][Command]> : never
}[keyof Cells]
type AnswersIn<Cells> = { [S in keyof Cells]: { [C in keyof Cells[S]]: AnswerOf<Cells[S][C]> }[keyof Cells[S]] }[
  keyof Cells
]
type AnyChange = { readonly [ChangeTypeId]: 'Move' | 'Stay' }
type RefusalIn<Answer> = Exclude<Answer, AnyChange>
type EventIn<Answer> = Answer extends AnyChange & { readonly events: ReadonlyArray<infer Event> } ? Event : never
type MovedTo<Answer> = Answer extends AnyChange & { readonly state: Result.Result<infer Next, Schema.SchemaError> }
  ? TagOf<Next>
  : never
type AnswerAt<Cells, S, Command> = S extends keyof Cells
  ? Command extends keyof Cells[S] ? AnswerOf<Cells[S][Command]> : never
  : never

type NeverMade<States extends AnyState, Command, Moves extends MoveTable<States, Command>, Cells> = {
  readonly [S in TagOfState<States>]: {
    readonly [C in TagOf<Command>]: `${C} never moves ${S} to ${Exclude<
      TagOfState<Target<Moves[S], C>>,
      MovedTo<AnswerAt<Cells, S, C>>
    >}; make that move or remove it`
  }[TagOf<Command>]
}[TagOfState<States>]

type MovesNoCommand<Moves, Command> = {
  readonly [S in keyof Moves]: Leftover<Exclude<keyof Moves[S], TagOf<Command>>, 'is not a command of this lifecycle'>
}

type ErrorTable = Readonly<Record<string, ReadonlyArray<TaggedSchema>>>

export type RefusalsOf<Errors, Command> = {
  readonly [C in TagOf<Command>]: C extends keyof Errors
    ? Errors[C] extends ReadonlyArray<infer One extends TaggedSchema> ? One['Type'] : never
    : never
}

type NeverRecorded<Event, Cells> = {
  readonly [
    Tag in Exclude<
      TagOf<Event>,
      TagOf<EventIn<AnswersIn<Cells>>>
    > as `no cell answers with the event ${Tag}; return it or remove it`
  ]: never
}

type NeverRefused<Refusals, Cells, Guarded> = {
  readonly [C in keyof Refusals & string]: `no cell answers ${C} with the error ${Exclude<
    TagOf<Refusals[C]>,
    TagOf<RefusalIn<AnswersTo<Cells, C>> | Guarded[C & keyof Guarded]>
  >}; return it or remove it`
}[keyof Refusals & string]

type Guards<Command, Refusals> = {
  readonly [C in TagOf<Command>]?: (
    command: Named<Command, C>,
    moment: Moment,
  ) => Refusals[C & keyof Refusals] | undefined
}
type GuardedBy<Given> = {
  readonly [C in keyof Given as undefined extends Given[C] ? never : C]: Exclude<AnswerOf<Given[C]>, undefined>
}

export interface Moved<States extends AnyState, Event> {
  readonly state: Of<States>
  readonly events: ReadonlyArray<Event>
}

export interface Lifecycle<States extends AnyState, Command, Event, Refusals>
  extends Part<Command, Event, Refusals, IllegalState, never>
{
  readonly initial: Of<States>
  readonly [KeepingTypeId]: Keeping
  decide<C extends Command>(
    this: void,
    state: Of<States>,
    command: C,
    moment: Moment,
  ): Result.Result<Moved<States, Event>, Refusals[TagOf<C> & keyof Refusals] | IllegalState>
  restore<Row>(this: void, stored: Row): Result.Result<Of<States>, IllegalState>
}

type WithoutData<States extends AnyState> = States extends AnyState
  ? [keyof DataOf<States['schema']>] extends [never] ? States : never
  : never

interface Shape<
  States extends ReadonlyArray<AnyState>,
  Commands extends ReadonlyArray<TaggedSchema>,
  Events extends ReadonlyArray<TaggedSchema>,
  Errors extends ErrorTable,
  Moves extends MoveTable<States[number], Commands[number]['Type']>,
> {
  readonly name: string
  readonly states: States
  readonly moves:
    & Moves
    & Leftover<Exclude<keyof Moves, TagOfState<States[number]>>, 'is not a state of this lifecycle'>
    & MovesNoCommand<Moves, NoInfer<Commands[number]['Type']>>
  readonly initial: NoInfer<WithoutData<States[number]>>
  readonly key: (command: NoInfer<Commands[number]['Type']>) => string
  readonly commands: Commands
  readonly events: Events
  readonly errors:
    & Errors
    & Leftover<Exclude<keyof Errors, TagOf<NoInfer<Commands[number]['Type']>>>, 'is not a command of this lifecycle'>
}

export interface Guarded<
  States extends AnyState,
  Command,
  Event,
  Refusals,
  Moves extends MoveTable<States, Command>,
  ByGuards,
> {
  readonly cells: <Cells extends Table<States, Command, Event, Refusals, Moves>>(
    cells:
      & Cells
      & NeverRecorded<Event, Cells>
      & {
        readonly [Word in NeverRefused<Refusals, Cells, ByGuards> | NeverMade<States, Command, Moves, Cells>]: never
      },
  ) => Lifecycle<States, Command, Event, Refusals>
}

export interface Declared<States extends AnyState, Command, Event, Refusals, Moves extends MoveTable<States, Command>>
  extends Guarded<States, Command, Event, Refusals, Moves, object>
{
  readonly guards: <Given extends Guards<Command, Refusals>>(
    guards: Given & Leftover<Exclude<keyof Given, TagOf<Command>>, 'is not a command of this lifecycle'>,
  ) => Guarded<States, Command, Event, Refusals, Moves, GuardedBy<Given>>
}

type ReflectedChange = Move<StateSchema, Tagged> | Stay<Tagged>
type ReflectedCell = (state: Tagged, command: Tagged, moment: Moment) => ReflectedChange | Tagged
type ReflectedCells = Readonly<Record<string, Readonly<Record<string, ReflectedCell>>>>
type ReflectedGuards = Readonly<Record<string, (command: Tagged, moment: Moment) => Tagged | undefined>>

interface ReflectedShape {
  readonly name: string
  readonly states: ReadonlyArray<AnyState>
  readonly initial: AnyState
  readonly key: (command: Tagged) => string
  readonly commands: ReadonlyArray<TaggedSchema>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ErrorTable
}

const isChange = (answer: ReflectedChange | Tagged): answer is ReflectedChange =>
  Predicate.hasProperty(answer, ChangeTypeId)

const isMove = (change: ReflectedChange): change is Move<StateSchema, Tagged> => change[ChangeTypeId] === 'Move'

export function make<
  const States extends ReadonlyArray<AnyState>,
  const Commands extends ReadonlyArray<TaggedSchema>,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ErrorTable,
  const Moves extends MoveTable<States[number], Commands[number]['Type']>,
>(
  shape: Shape<States, Commands, Events, Errors, Moves>,
): Declared<
  States[number],
  Commands[number]['Type'],
  Events[number]['Type'],
  RefusalsOf<Errors, Commands[number]['Type']>,
  Moves
>
export function make({ commands, errors: errorsOf, events, initial, key, name, states }: ReflectedShape): object {
  const owner = `lifecycle "${name}"`
  const errors = Arr.dedupe(Object.values(errorsOf).flat())
  refuseSharedTag({ owner, kind: 'states', schemas: states.map(({ schema }) => schema) })
  refuseSharedTag({ owner, kind: 'commands', schemas: commands })
  refuseSharedTag({ owner, kind: 'events', schemas: events })
  refuseSharedTag({ owner, kind: 'errors', schemas: errors })

  const illegal = ({ message }: { readonly message: string }) => IllegalState.make({ lifecycle: name, issue: message })
  const stateSchema = Schema.Union(states.map(({ schema }) => schema))
  const read = Schema.decodeUnknownResult(stateSchema)
  const saved = Schema.toCodecJson(stateSchema)
  const readSaved = Schema.decodeResult(saved)
  const writeSaved = Schema.encodeResult(saved)
  const answers = answersOf({ errors, events })
  const first = initial.enter({}, []).state
  if (Result.isFailure(first)) throw new TypeError(illegal(first.failure).message)

  const follow = (current: Tagged, change: ReflectedChange) =>
    isMove(change)
      ? change.state.pipe(
        Result.mapBoth({ onFailure: illegal, onSuccess: (next) => ({ state: next, events: change.events }) }),
      )
      : Result.succeed({ state: current, events: change.events })

  const guardedBy = (guards: ReflectedGuards) => ({
    cells: (cells: ReflectedCells) => {
      const table = new Map(Object.entries(cells).map(([tag, row]) => [tag, new Map(Object.entries(row))]))
      const guarding = new Map(Object.entries(guards))
      const decide = (current: Tagged, command: Tagged, moment: Moment) => {
        const answer = guarding.get(command._tag)?.(command, moment) ??
          table.get(current._tag)?.get(command._tag)?.(current, command, moment)
        if (answer === undefined) {
          return Result.fail(illegal({ message: `${current._tag} has no cell for ${command._tag}` }))
        }
        return isChange(answer) ? follow(current, answer) : Result.fail(answer)
      }
      const recordFor = (command: Tagged): Kept => ({
        name: { record: name, key: key(command) },
        read: Option.match({
          onNone: () => Result.succeed(first.success),
          onSome: ({ state: stored }) => Result.mapError(readSaved(stored), illegal),
        }),
        write: (next) => Result.mapError(writeSaved(next), illegal),
      })
      const run = (command: Tagged) => {
        const record = recordFor(command)
        return decidedOver({
          records: [record],
          decide: (states, moment) =>
            Result.map(
              decide(Option.getOrElse(HashMap.get(states, record.name), () => first.success), command, moment),
              ({ events: happened, state: next }) => ({ states: HashMap.make([record.name, next]), events: happened }),
            ),
        })
      }
      const keeping: Keeping = {
        errors,
        restore: (stored) => Result.mapError(readSaved(stored), illegal),
        recordFor,
        decide,
      }
      const lifecycle = {
        [PartTypeId]: (refusals: never) => refusals,
        [HandlingTypeId]: handlerOf({ commands, handle: (command) => ({ answers, run: run(command) }) }),
        [KeepingTypeId]: keeping,
        name,
        commands,
        events,
        initial: first.success,
        decide,
        restore: <Row>(stored: Row) => read(stored).pipe(Result.mapError(illegal)),
      }
      return Object.assign(lifecycle, {
        [OutlineTypeId]: {
          keeps: [{ record: name, lifecycle, commands, keeping }],
          commands,
          events,
          errors,
          hears: [],
        } satisfies Outline,
      })
    },
  })
  return { ...guardedBy({}), guards: guardedBy }
}

export type {
  AnswerAt,
  AnswersIn,
  AnswersTo,
  AnyChange,
  AnyState,
  Change,
  ChangeTypeId,
  ErrorTable,
  EventIn,
  GuardedBy,
  Guards,
  Made,
  MovedTo,
  MovesNoCommand,
  MovesTo,
  MoveTable,
  NeverMade,
  NeverRecorded,
  NeverRefused,
  RefusalIn,
  Shape,
  StateNamed,
  Table,
  TagOfState,
  Target,
  WithoutData,
}
