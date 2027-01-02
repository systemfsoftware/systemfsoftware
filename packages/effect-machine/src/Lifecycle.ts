import type * as Brand from 'effect/Brand'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { HandlingTypeId } from './Handling.js'
import type { Handled, Read } from './Handling.js'
import { answersOf, handlerOf } from './internal/answers.js'
import { oneTagOf, refuseSharedTag } from './internal/tagged-data.js'
import { IllegalState } from './Lifecycle.schema.js'
import { PartTypeId } from './Part.js'
import type { Part } from './Part.js'
import type { AnswerOf, DataOf, Named, OneTag, StateSchema, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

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

type Table<States extends AnyState, Command, Event, Refusal> = {
  readonly [S in TagOfState<States>]: {
    readonly [C in TagOf<Command>]: (
      state: Of<StateNamed<States, S>>,
      command: Named<Command, C>,
    ) => Move<States['schema'], Event> | Stay<Event> | Refusal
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

export type RefusalsIn<Cells, Command> = {
  readonly [C in TagOf<Command>]: RefusalIn<AnswersTo<Cells, C>>
}

type NeverAnswered<Word extends string, Declared, Used> = [Exclude<TagOf<Declared>, TagOf<Used>>] extends [never]
  ? object
  : {
    readonly [
      Tag in Exclude<TagOf<Declared>, TagOf<Used>> as `no cell answers with the ${Word} ${Tag}; return it or remove it`
    ]: never
  }

export interface Moved<States extends AnyState, Event> {
  readonly state: Of<States>
  readonly events: ReadonlyArray<Event>
}

export interface Lifecycle<States extends AnyState, Command, Event, Refusals>
  extends Part<Command, Event, Refusals, IllegalState, never>
{
  readonly initial: Of<States>
  decide<C extends Command>(
    this: void,
    state: Of<States>,
    command: C,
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
  Errors extends ReadonlyArray<TaggedSchema>,
> {
  readonly name: string
  readonly states: States
  readonly initial: NoInfer<WithoutData<States[number]>>
  readonly key: (command: NoInfer<Commands[number]['Type']>) => string
  readonly commands: Commands
  readonly events: Events
  readonly errors: Errors
}

export interface Declared<States extends AnyState, Command, Event, Refusal> {
  readonly cells: <Cells extends Table<States, Command, Event, Refusal>>(
    cells:
      & Cells
      & NeverAnswered<'event', Event, EventIn<AnswersIn<Cells>>>
      & NeverAnswered<'error', Refusal, RefusalIn<AnswersIn<Cells>>>,
  ) => Lifecycle<States, Command, Event, RefusalsIn<Cells, Command>>
}

type ReflectedChange = Move<StateSchema, Tagged> | Stay<Tagged>
type ReflectedCell = (state: Tagged, command: Tagged) => ReflectedChange | Tagged
type ReflectedCells = Readonly<Record<string, Readonly<Record<string, ReflectedCell>>>>

interface ReflectedShape {
  readonly name: string
  readonly states: ReadonlyArray<AnyState>
  readonly initial: AnyState
  readonly key: (command: Tagged) => string
  readonly commands: ReadonlyArray<TaggedSchema>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ReadonlyArray<TaggedSchema>
}

const isChange = (answer: ReflectedChange | Tagged): answer is ReflectedChange =>
  Predicate.hasProperty(answer, ChangeTypeId)

const isIllegal = Schema.is(IllegalState)

const isMove = (change: ReflectedChange): change is Move<StateSchema, Tagged> => change[ChangeTypeId] === 'Move'

export function make<
  const States extends ReadonlyArray<AnyState>,
  const Commands extends ReadonlyArray<TaggedSchema>,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ReadonlyArray<TaggedSchema>,
>(
  shape: Shape<States, Commands, Events, Errors>,
): Declared<States[number], Commands[number]['Type'], Events[number]['Type'], Errors[number]['Type']>
export function make({ commands, errors, events, initial, key, name, states }: ReflectedShape): object {
  const owner = `lifecycle "${name}"`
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

  return {
    cells: (cells: ReflectedCells) => {
      const table = new Map(Object.entries(cells).map(([tag, row]) => [tag, new Map(Object.entries(row))]))
      const decide = (current: Tagged, command: Tagged) => {
        const answer = table.get(current._tag)?.get(command._tag)?.(current, command)
        if (answer === undefined) {
          return Result.fail(illegal({ message: `${current._tag} has no cell for ${command._tag}` }))
        }
        return isChange(answer) ? follow(current, answer) : Result.fail(answer)
      }
      const run = (command: Tagged) =>
      <Failure, Services>(
        readRow: Read<Failure, Services>,
      ): Effect.Effect<Handled, Failure | IllegalState, Services> =>
        Effect.gen(function*() {
          const record = { record: name, key: key(command) }
          const row = yield* readRow(record)
          const current = yield* Option.match(row, {
            onNone: () => Effect.succeed(first.success),
            onSome: ({ state: stored }) => Effect.fromResult(Result.mapError(readSaved(stored), illegal)),
          })
          const decided = decide(current, command)
          if (Result.isFailure(decided)) {
            return isIllegal(decided.failure)
              ? yield* decided.failure
              : { answer: { _tag: 'Refused', refusal: decided.failure }, writes: [] }
          }
          const { events: happened, state: next } = decided.success
          const version = Option.match(row, { onNone: () => 0, onSome: (found) => found.version })
          const written = yield* Effect.fromResult(Result.mapError(writeSaved(next), illegal))
          return {
            answer: { _tag: 'Accepted', events: happened },
            writes: [{ ...record, version, state: written }],
          }
        })
      return {
        [PartTypeId]: (refusals: never) => refusals,
        [HandlingTypeId]: handlerOf({ commands, handle: (command) => ({ answers, run: run(command) }) }),
        name,
        commands,
        events,
        initial: first.success,
        decide,
        restore: <Row>(stored: Row) => read(stored).pipe(Result.mapError(illegal)),
      }
    },
  }
}

export type {
  AnswersIn,
  AnswersTo,
  AnyChange,
  AnyState,
  Change,
  ChangeTypeId,
  EventIn,
  Made,
  NeverAnswered,
  RefusalIn,
  Shape,
  StateNamed,
  Table,
  TagOfState,
  WithoutData,
}
