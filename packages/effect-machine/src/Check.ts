import * as Arr from 'effect/Array'
import type * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import type * as Layer from 'effect/Layer'
import * as Random from 'effect/Random'
import type * as Schema from 'effect/Schema'
import { Broken, NeverHappened } from './Check.schema.js'
import type { Domain, Happened } from './Domain.js'
import { spokenOf } from './internal/hearing.js'
import { sayHeard, sayPlay } from './internal/plays.js'
import { tagsOf } from './internal/schema-tags.js'
import { searchOver } from './internal/search.js'
import type { Found } from './internal/search.js'
import { stageOf } from './internal/stage.js'
import type { Checked, Rules, Stage as Played } from './internal/stage.js'
import { diceOf } from './internal/vary.js'
import { OutlineTypeId } from './Keeping.js'
import type { FactsSchema, Stage } from './Process.js'
import type { AnySavedState, Of, SavedRecord } from './record.js'
import type { Store } from './Store.js'
import type { StateSchema, Tagged } from './TaggedData.js'

export { Broken, NeverHappened } from './Check.schema.js'

export interface Records {
  /** Every record of this kind that was saved. */
  readonly all: <States extends AnySavedState, Command, Event, Refusals>(
    record: SavedRecord<States, Command, Event, Refusals>,
  ) => ReadonlyArray<{ readonly key: string; readonly state: Of<States> }>
  /** One record, in its first state when it was never saved. */
  readonly get: <States extends AnySavedState, Command, Event, Refusals>(
    record: SavedRecord<States, Command, Event, Refusals>,
    key: string,
  ) => Of<States>
}

export type Heard = <S extends StateSchema, Facts extends FactsSchema>(
  stage: Stage<S, Facts>,
) => Facts['Type'] | undefined

export interface Sends<Command> {
  readonly command: Command
  readonly due: DateTime.Utc
}

export interface Step<Command, Event, Refusal> {
  readonly command: Command
  readonly events: ReadonlyArray<Event>
  readonly refusal: Refusal | undefined
  readonly sends: ReadonlyArray<Sends<Command>>
  /** An event caused it; nobody asked for it. */
  readonly sent: boolean
  readonly heard: Heard
  readonly now: DateTime.Utc
  readonly before: Records
  readonly after: Records
}

export interface Rest<Command, Event, Refusal> {
  readonly steps: ReadonlyArray<Step<Command, Event, Refusal>>
  readonly records: Records
}

export interface Seen<Command, Event, Refusal> extends Step<Command, Event, Refusal> {
  readonly steps: ReadonlyArray<Step<Command, Event, Refusal>>
}

export interface Options<
  Command,
  Event,
  Refusals,
  Inside extends Happened<Tagged, Tagged>,
  Failure,
  Services,
  DrawFailure,
> {
  readonly domain: Domain<Command, Event, Refusals, Inside, Failure, Services>
  /** Makes values of a schema. It comes from the test, because this library ships no generator. */
  readonly draw: <S extends Schema.Constraint>(schema: S) => Effect.Effect<ReadonlyArray<S['Type']>, DrawFailure>
  readonly examples?: ReadonlyArray<Command>
  /** Holds after every save. */
  readonly always?: Readonly<
    Record<string, (seen: Seen<Inside['command'], Inside['event'], Refusals[keyof Refusals]>) => boolean>
  >
  /** Holds once everything sent has run and a week has passed. */
  readonly atRest?: Readonly<
    Record<string, (rest: Rest<Inside['command'], Inside['event'], Refusals[keyof Refusals]>) => boolean>
  >
  /** How many sequences are played. Four times as many, as long as a declared answer was never given. */
  readonly runs?: number
  /** The most commands, deliveries and waits one sequence adds. */
  readonly steps?: number
  readonly seed?: string
  /** A new, empty store. The search runs in memory; the sequences that led to the rarest places are then played on this. */
  readonly store?: Layer.Layer<Store>
}

// How many sequences are played again on a given store.
const ON_STORE = 25

/** What was played. No rule broke; that is a search, not a proof. */
export interface Report {
  readonly rules: ReadonlyArray<string>
  readonly runs: number
  readonly saves: number
  readonly seed: string
}

interface ReflectedOptions extends Partial<Rules> {
  readonly domain: Checked
  readonly draw: <S extends Schema.Constraint>(schema: S) => Effect.Effect<ReadonlyArray<S['Type']>, Tagged>
  readonly examples?: ReadonlyArray<Tagged>
  readonly runs?: number
  readonly steps?: number
  readonly seed?: string
  readonly store?: Layer.Layer<Store>
}

interface Telling {
  readonly found: Found
  readonly again: Played['replay']
  readonly shorten: Played['shorten']
}

/** Plays many short and long sequences of commands on the real code, and fails with the shortest one that breaks a rule. */
export function run<
  Command,
  Event,
  Refusals,
  Inside extends Happened<Tagged, Tagged>,
  Failure,
  Services,
  DrawFailure = never,
>(
  options: Options<Command, Event, Refusals, Inside, Failure, Services, DrawFailure>,
): Effect.Effect<Report, Broken | NeverHappened | DrawFailure, Services>
export function run(
  { always = {}, atRest = {}, domain, draw, examples = [], runs = 10_000, seed = 'check', steps = 12, store }:
    ReflectedOptions,
): object {
  const { errors, events, hears } = domain[OutlineTypeId]
  const declared = [...events, ...errors].flatMap(tagsOf)

  const tell = Effect.fnUntraced(function*({ again, found: { fault, plays: found }, shorten }: Telling) {
    const plays = yield* shorten({ again, found, rule: fault.rule })
    const { fault: last, heardBy } = yield* again(plays)
    return yield* Broken.make({
      seed,
      story: plays.map((play) => `${sayPlay(play)}${sayHeard(heardBy.get(play) ?? [])}`),
      ...last ?? {
        rule: 'the same commands give the same answers',
        issue: `"${fault.rule}" broke once, and not when the same commands were played again`,
      },
    })
  })

  return Effect.gen(function*() {
    const random = yield* Random.Random
    const spoken = yield* Effect.forEach(
      hears,
      ({ facts, stage: of }) => Effect.map(draw(facts), (values) => [of, spokenOf({ facts, made: values })] as const),
    )
    const stage = stageOf({ domain, rules: { always, atRest }, spoken })
    const { replay, replayOn, shorten } = stage
    const made = yield* Effect.forEach(
      domain.commands,
      (schema) => Effect.map(draw(schema), (values) => Arr.getSomes(values.map((value) => stage.write(value)))),
    )
    const search = searchOver({
      dice: diceOf(() => random.nextDoubleUnsafe()),
      examples: Arr.getSomes(examples.map((command) => stage.write(command))),
      made,
      most: steps,
      stage,
    })
    const missing = () => declared.filter((tag) => !search.met.has(tag))
    let count = 0
    while (count < runs || (missing().length > 0 && count < runs * 4)) {
      count += 1
      const found = yield* search.advance
      if (found !== undefined) return yield* tell({ found, shorten, again: replay })
    }
    if (missing().length > 0) return yield* NeverHappened.make({ tags: missing(), runs: count })
    if (store !== undefined) {
      const again = replayOn(store)
      for (const plays of search.rarestPlays(ON_STORE)) {
        const { fault } = yield* again(plays)
        if (fault !== undefined) return yield* tell({ again, shorten, found: { fault, plays } })
      }
    }
    return { rules: [...Object.keys(always), ...Object.keys(atRest)], runs: count, saves: search.saves(), seed }
  }).pipe(Random.withSeed(seed))
}
