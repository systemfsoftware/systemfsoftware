import type * as Brand from 'effect/Brand'
import * as Predicate from 'effect/Predicate'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { tagsOf } from './internal/schema-tags.js'
import { IllegalState } from './Lifecycle.schema.js'
import type { AtLeastTwoDistinct } from './Workflow.js'

export { IllegalState } from './Lifecycle.schema.js'

type Tagged = { readonly _tag: string }
type TagOf<T> = T extends { readonly _tag: infer Tag extends string } ? Tag : never
type Named<T, Tag> = Extract<T, { readonly _tag: Tag }>

export type TaggedSchema = Schema.Constraint & { readonly Type: Tagged; readonly DecodingServices: never }

export type StateSchema = Schema.Constraint & {
  readonly Type: Tagged
  readonly Rebuild: Schema.Constraint & { readonly Type: Tagged }
  readonly DecodingServices: never
  readonly fields: Schema.Struct.Fields
}

type OneTag<S extends StateSchema> = string extends TagOf<S['Type']>
  ? { readonly 'a state carries one literal tag, not string': never }
  : true extends AtLeastTwoDistinct<TagOf<S['Type']>>
    ? { readonly 'a state carries one literal tag, not several': never }
  : object

type DataOf<S extends StateSchema> = Omit<S['Type'], '_tag'>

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
  const tags = tagsOf(schema)
  if (tags.length !== 1) {
    throw new TypeError(`a state carries one literal tag, and this one has ${tags.length}: [${tags.join(', ')}]`)
  }
  const make = Schema.decodeUnknownResult(Schema.toType(Schema.brand('Lifecycle.state')(schema)))
  return {
    schema,
    enter: (data, events) => ({ [ChangeTypeId]: 'Move', state: make({ ...data, _tag: tags[0] }), events }),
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

type AnswerOf<Cell> = Cell extends (...args: never) => infer Answer ? Answer : never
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

export interface Lifecycle<States extends AnyState, Command, Event, Refusals> {
  readonly name: string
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
  readonly commands: ReadonlyArray<TaggedSchema>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ReadonlyArray<TaggedSchema>
}

const isChange = (answer: ReflectedChange | Tagged): answer is ReflectedChange =>
  Predicate.hasProperty(answer, ChangeTypeId)

const isMove = (change: ReflectedChange): change is Move<StateSchema, Tagged> => change[ChangeTypeId] === 'Move'

const refuseSharedTag = (name: string, kind: string, schemas: ReadonlyArray<object>): void => {
  const tags = schemas.flatMap((schema) => tagsOf(schema))
  const shared = tags.find((tag, index) => tags.indexOf(tag) !== index)
  if (shared !== undefined) throw new TypeError(`lifecycle "${name}": two ${kind} share the _tag "${shared}"`)
}

export function make<
  const States extends ReadonlyArray<AnyState>,
  const Commands extends ReadonlyArray<TaggedSchema>,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ReadonlyArray<TaggedSchema>,
>(
  shape: Shape<States, Commands, Events, Errors>,
): Declared<States[number], Commands[number]['Type'], Events[number]['Type'], Errors[number]['Type']>
export function make({ commands, errors, events, initial, name, states }: ReflectedShape): object {
  refuseSharedTag(name, 'states', states.map(({ schema }) => schema))
  refuseSharedTag(name, 'commands', commands)
  refuseSharedTag(name, 'events', events)
  refuseSharedTag(name, 'errors', errors)

  const illegal = ({ message }: { readonly message: string }) => IllegalState.make({ lifecycle: name, issue: message })
  const read = Schema.decodeUnknownResult(Schema.Union(states.map(({ schema }) => schema)))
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
      return {
        name,
        initial: first.success,
        decide: (current: Tagged, command: Tagged) => {
          const answer = table.get(current._tag)?.get(command._tag)?.(current, command)
          if (answer === undefined) {
            return Result.fail(illegal({ message: `${current._tag} has no cell for ${command._tag}` }))
          }
          return isChange(answer) ? follow(current, answer) : Result.fail(answer)
        },
        restore: <Row>(stored: Row) => read(stored).pipe(Result.mapError(illegal)),
      }
    },
  }
}
