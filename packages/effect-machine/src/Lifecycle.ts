import type * as Brand from 'effect/Brand'
import * as Match from 'effect/Match'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as SchemaParser from 'effect/SchemaParser'
import { tagsOf } from './internal/schema-tags.js'
import { IllegalState } from './Lifecycle.schema.js'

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

type DataOf<S extends StateSchema> = Omit<S['~type.make.in'], '_tag'>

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

export interface Move<S extends StateSchema, Event> {
  readonly _tag: 'Move'
  readonly state: Result.Result<Made<S>, Schema.SchemaError>
  readonly events: ReadonlyArray<Event>
}

export interface Stay<Event> {
  readonly _tag: 'Stay'
  readonly events: ReadonlyArray<Event>
}

export const state = <S extends StateSchema>(schema: S): State<S> => {
  const [tag] = tagsOf(schema)
  const make = Schema.decodeUnknownResult(Schema.toType(Schema.brand('Lifecycle.state')(schema)))
  return { schema, enter: (data, events) => ({ _tag: 'Move', state: make({ ...data, _tag: tag }), events }) }
}

export const stay = <const Events extends ReadonlyArray<Tagged>>(...events: Events): Stay<Events[number]> => ({
  _tag: 'Stay',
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
type RefusalIn<Answer> = Exclude<Answer, { readonly _tag: 'Move' | 'Stay' }>
type EventIn<Answer> = Answer extends { readonly _tag: 'Move' | 'Stay'; readonly events: ReadonlyArray<infer Event> }
  ? Event
  : never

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
  restore(this: void, stored: object): Result.Result<Of<States>, IllegalState>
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

type ReflectedAnswer = Move<StateSchema, Tagged> | Stay<Tagged> | Tagged | undefined
type ReflectedCell = (state: Tagged, command: Tagged) => ReflectedAnswer
type ReflectedCells = Readonly<Record<string, Readonly<Record<string, ReflectedCell>>>>

interface ReflectedShape {
  readonly name: string
  readonly states: ReadonlyArray<{ readonly schema: StateSchema }>
  readonly initial: { readonly schema: StateSchema }
}

export function make<
  const States extends ReadonlyArray<AnyState>,
  const Commands extends ReadonlyArray<TaggedSchema>,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ReadonlyArray<TaggedSchema>,
>(
  shape: Shape<States, Commands, Events, Errors>,
): Declared<States[number], Commands[number]['Type'], Events[number]['Type'], Errors[number]['Type']>
export function make({ initial, name, states }: ReflectedShape): object {
  const illegal = ({ message }: { readonly message: string }) => IllegalState.make({ lifecycle: name, issue: message })
  const read = Schema.decodeUnknownResult(Schema.Union(states.map(({ schema }) => schema)))
  return {
    cells: (cells: ReflectedCells) => ({
      name,
      initial: SchemaParser.make(initial.schema)({}),
      decide: (current: Tagged, command: Tagged) =>
        Match.value(cells[current._tag]?.[command._tag]?.(current, command)).pipe(
          Match.when(undefined, () => Result.fail(illegal({ message: `${current._tag} has no cells` }))),
          Match.tag(
            'Move',
            ({ events, state }) =>
              state.pipe(Result.mapBoth({ onFailure: illegal, onSuccess: (next) => ({ state: next, events }) })),
          ),
          Match.tag('Stay', ({ events }) => Result.succeed({ state: current, events })),
          Match.orElse((refusal) => Result.fail(refusal)),
        ),
      restore: (stored: object) => read(stored).pipe(Result.mapError(illegal)),
    }),
  }
}

type RefusesAll<Refusal, Tags extends string> = { readonly [Tag in Tags]: () => Refusal }

export function refuse<Refusal extends Tagged, const Tags extends ReadonlyArray<string>>(
  cells: { readonly commands: Tags; readonly with: () => Refusal },
): RefusesAll<Refusal, Tags[number]>
export function refuse(cells: { readonly commands: ReadonlyArray<string>; readonly with: () => Tagged }) {
  return Object.fromEntries(cells.commands.map((tag) => [tag, cells.with]))
}
