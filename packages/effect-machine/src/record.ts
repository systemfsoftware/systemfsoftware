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
import { bridge } from './internal/vendor-bridge.js'
import { KeepingTypeId, OutlineTypeId } from './Keeping.js'
import type { Keeping, Kept, Moment, Outline } from './Keeping.js'
import { PartTypeId } from './Part.js'
import type { Part } from './Part.js'
import { IllegalState } from './record.schema.js'
import type { DataOf, Leftover, Named, OneTag, StateSchema, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

/** A state that a record may be saved in. */
export interface SavedState<S extends StateSchema> {
  readonly schema: S
  enter<const Events extends ReadonlyArray<Tagged>>(
    this: void,
    data: DataOf<S>,
    events: Events,
  ): Move<S, Events[number]>
}

export type AnySavedState = SavedState<StateSchema>
type TagOfState<S extends AnySavedState> = TagOf<S['schema']['Type']>
type StateNamed<S extends AnySavedState, Tag> = S extends AnySavedState ? TagOfState<S> extends Tag ? S : never : never

type Made<S extends StateSchema> = S['Rebuild']['Type'] & Brand.Brand<'Machine.state'>

export type Of<S extends AnySavedState> = Made<S['schema']>

const ChangeTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Machine/Change')

interface Change<Kind extends 'Move' | 'Stay', Event> {
  readonly [ChangeTypeId]: Kind
  readonly events: ReadonlyArray<Event>
}

export interface Move<S extends StateSchema, Event> extends Change<'Move', Event> {
  readonly state: Result.Result<Made<S>, Schema.SchemaError>
}

export interface Stay<Event> extends Change<'Stay', Event> {}

type PlainName<S extends StateSchema> = TagOf<S['Type']> extends '' | `#${string}` | `${string}.${string}` ? {
    readonly 'XState reads a dot or a leading # in the name of a state as a path; give this state another tag': never
  }
  : object

export const state = <S extends StateSchema>(schema: S & OneTag<S> & PlainName<S>): SavedState<S> => {
  const tag = oneTagOf(schema)
  const make = Schema.decodeUnknownResult(Schema.toType(Schema.brand('Machine.state')(schema)))
  return {
    schema,
    enter: (data, events) => ({ [ChangeTypeId]: 'Move', state: make({ ...data, _tag: tag }), events }),
  }
}

export const stay = <const Events extends ReadonlyArray<Tagged>>(...events: Events): Stay<Events[number]> => ({
  [ChangeTypeId]: 'Stay',
  events,
})

type MovesTo<S extends AnySavedState, Event> = S extends AnySavedState ? Move<S['schema'], Event> : never

type AnyChange = { readonly [ChangeTypeId]: 'Move' | 'Stay' }
type RefusalIn<Answer> = Exclude<Answer, AnyChange>
type EventIn<Answer> = Answer extends AnyChange & { readonly events: ReadonlyArray<infer Event> } ? Event : never
type MovedTo<Answer> = Answer extends AnyChange & { readonly state: Result.Result<infer Next, Schema.SchemaError> }
  ? TagOf<Next>
  : never

const ToTypeId: unique symbol = Symbol.for('@systemfsoftware/effect-machine/Machine/To')

/** An answer that may lead to one of the named states. */
export interface To<State, Command, Targets extends ReadonlyArray<AnySavedState>, Answer> {
  readonly [ToTypeId]: Targets
  readonly answer: (state: State, command: Command, moment: Moment) => Answer
}

/** Says which states an answer may lead to. An answer without it stays where it is, or refuses. */
export const to =
  <const Targets extends ReadonlyArray<AnySavedState>>(...targets: Targets) =>
  <State, Command, Answer extends MovesTo<Targets[number], Tagged> | Stay<Tagged> | Tagged>(
    answer: (state: State, command: Command, moment: Moment) => Answer,
  ): To<State, Command, Targets, Answer> => ({ [ToTypeId]: targets, answer })

type Cell<State, Command, States extends AnySavedState, Event, Refusal> =
  | ((state: State, command: Command, moment: Moment) => Stay<Event> | Refusal)
  | To<State, Command, ReadonlyArray<States>, MovesTo<States, Event> | Stay<Event> | Refusal>

type Cells<States extends AnySavedState, Command, Event, Refusals> = {
  readonly [S in TagOfState<States>]: {
    readonly [C in TagOf<Command>]: Cell<
      Of<StateNamed<States, S>>,
      Named<Command, C>,
      States,
      Event,
      Refusals[C & keyof Refusals]
    >
  }
}

type AnswerIn<One> = One extends { readonly [ToTypeId]: object; readonly answer: (...args: never) => infer Answer }
  ? Answer
  : One extends (...args: never) => infer Answer ? Answer
  : never
type AnswersTo<Rows, Command> = {
  [S in keyof Rows]: Command extends keyof Rows[S] ? AnswerIn<Rows[S][Command]> : never
}[keyof Rows]
type AnswersIn<Rows> = { [S in keyof Rows]: { [C in keyof Rows[S]]: AnswerIn<Rows[S][C]> }[keyof Rows[S]] }[keyof Rows]

type ErrorTable = Readonly<Record<string, ReadonlyArray<TaggedSchema>>>

export type RefusalsOf<Errors, Command> = {
  readonly [C in TagOf<Command>]: C extends keyof Errors
    ? Errors[C] extends ReadonlyArray<infer One extends TaggedSchema> ? One['Type'] : never
    : never
}

type Unentered<One> = One extends {
  readonly [ToTypeId]: ReadonlyArray<infer Target extends AnySavedState>
  readonly answer: (...args: never) => infer Answer
} ? Exclude<TagOfState<Target>, MovedTo<Answer>>
  : never

type NeverEntered<Rows> = {
  readonly [S in keyof Rows & string]: {
    readonly [C in keyof Rows[S] & string]: `${C} never moves ${S} to ${Unentered<
      Rows[S][C]
    >}; make that move or remove it`
  }[keyof Rows[S] & string]
}[keyof Rows & string]

type NeverRecorded<Event, Rows> = {
  readonly [
    Tag in Exclude<
      TagOf<Event>,
      TagOf<EventIn<AnswersIn<Rows>>>
    > as `no state answers with the event ${Tag}; return it or remove it`
  ]: never
}

type NeverRefused<Refusals, Rows> = {
  readonly [C in keyof Refusals & string]: `no state answers ${C} with the error ${Exclude<
    TagOf<Refusals[C]>,
    TagOf<RefusalIn<AnswersTo<Rows, C>>>
  >}; return it or remove it`
}[keyof Refusals & string]

export interface Moved<States extends AnySavedState, Event> {
  readonly state: Of<States>
  readonly events: ReadonlyArray<Event>
}

/** A machine whose state is saved between commands. A `Store` saves it; nothing keeps running. */
export interface SavedRecord<States extends AnySavedState, Command, Event, Refusals>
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

type WithoutData<States extends AnySavedState> = States extends AnySavedState
  ? [keyof DataOf<States['schema']>] extends [never] ? States : never
  : never

interface RecordShape<
  States extends ReadonlyArray<AnySavedState>,
  Commands extends ReadonlyArray<TaggedSchema>,
  Events extends ReadonlyArray<TaggedSchema>,
  Errors extends ErrorTable,
> {
  readonly name: string
  readonly states: States
  readonly initial: NoInfer<WithoutData<States[number]>>
  readonly key: (command: NoInfer<Commands[number]['Type']>) => string
  readonly commands: Commands
  readonly events: Events
  readonly errors:
    & Errors
    & Leftover<Exclude<keyof Errors, TagOf<NoInfer<Commands[number]['Type']>>>, 'is not a command of this record'>
}

export interface Declared<States extends AnySavedState, Command, Event, Refusals> {
  readonly answers: <Rows extends Cells<States, Command, Event, Refusals>>(
    answers:
      & Rows
      & NeverRecorded<Event, Rows>
      & { readonly [Word in NeverRefused<Refusals, Rows> | NeverEntered<Rows>]: never },
  ) => SavedRecord<States, Command, Event, Refusals>
}

type ReflectedChange = Move<StateSchema, Tagged> | Stay<Tagged>
type ReflectedAnswer = (state: Tagged, command: Tagged, moment: Moment) => ReflectedChange | Tagged
type ReflectedCell = ReflectedAnswer | { readonly [ToTypeId]: object; readonly answer: ReflectedAnswer }
type ReflectedRows = Readonly<Record<string, Readonly<Record<string, ReflectedCell>>>>

interface ReflectedShape {
  readonly name: string
  readonly states: ReadonlyArray<AnySavedState>
  readonly initial: AnySavedState
  readonly key: (command: Tagged) => string
  readonly commands: ReadonlyArray<TaggedSchema>
  readonly events: ReadonlyArray<TaggedSchema>
  readonly errors: ErrorTable
}

const isChange = (answer: ReflectedChange | Tagged): answer is ReflectedChange =>
  Predicate.hasProperty(answer, ChangeTypeId)

const isMove = (change: ReflectedChange): change is Move<StateSchema, Tagged> => change[ChangeTypeId] === 'Move'

const answerOf = (cell: ReflectedCell): ReflectedAnswer => Predicate.isFunction(cell) ? cell : cell.answer

/**
 * A record that is saved between commands: its states, the commands it takes, and what each state answers to each
 * command. XState holds the states, refuses and moves.
 */
export function record<
  const States extends ReadonlyArray<AnySavedState>,
  const Commands extends ReadonlyArray<TaggedSchema>,
  const Events extends ReadonlyArray<TaggedSchema>,
  const Errors extends ErrorTable,
>(
  shape: RecordShape<States, Commands, Events, Errors>,
): Declared<
  States[number],
  Commands[number]['Type'],
  Events[number]['Type'],
  RefusalsOf<Errors, Commands[number]['Type']>
>
export function record({ commands, errors: errorsOf, events, initial, key, name, states }: ReflectedShape): object {
  const owner = `record "${name}"`
  const errors = Arr.dedupe(Object.values(errorsOf).flat())
  refuseSharedTag({ owner, kind: 'states', schemas: states.map(({ schema }) => schema) })
  refuseSharedTag({ owner, kind: 'commands', schemas: commands })
  refuseSharedTag({ owner, kind: 'events', schemas: events })
  refuseSharedTag({ owner, kind: 'errors', schemas: errors })

  const illegal = ({ message }: { readonly message: string }) => IllegalState.make({ record: name, issue: message })
  const stateSchema = Schema.Union(states.map(({ schema }) => schema))
  const read = Schema.decodeUnknownResult(stateSchema)
  const saved = Schema.toCodecJson(stateSchema)
  const readSaved = Schema.decodeResult(saved)
  const writeSaved = Schema.encodeResult(saved)
  const answers = answersOf({ errors, events })
  const first = initial.enter({}, []).state
  if (Result.isFailure(first)) throw new TypeError(illegal(first.failure).message)

  const ruleOf = (cell: ReflectedCell) => {
    const answer = answerOf(cell)
    return (current: Tagged, command: Tagged, moment: Moment) => {
      const said = answer(current, command, moment)
      if (!isChange(said)) return Result.fail(said)
      return isMove(said)
        ? Result.mapBoth(said.state, {
          onFailure: illegal,
          onSuccess: (next) => ({ state: next, events: said.events }),
        })
        : Result.succeed({ state: current, events: said.events })
    }
  }

  return {
    answers: (rows: ReflectedRows) => {
      const decide = bridge.recordDecider({
        first: first.success,
        rules: Object.entries(rows).map(([tag, row]) =>
          [tag, Object.entries(row).map(([command, cell]) => [command, ruleOf(cell)] as const)] as const
        ),
      })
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
      const made = {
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
      return Object.assign(made, {
        [OutlineTypeId]: {
          keeps: [{ record: name, part: made, commands, keeping }],
          commands,
          events,
          errors,
          hears: [],
        } satisfies Outline,
      })
    },
  }
}

export type {
  AnswerIn,
  AnswersIn,
  AnswersTo,
  AnyChange,
  Cell,
  Cells,
  Change,
  ChangeTypeId,
  ErrorTable,
  EventIn,
  Made,
  MovedTo,
  MovesTo,
  NeverEntered,
  NeverRecorded,
  NeverRefused,
  PlainName,
  RecordShape,
  RefusalIn,
  StateNamed,
  TagOfState,
  ToTypeId,
  Unentered,
  WithoutData,
}
