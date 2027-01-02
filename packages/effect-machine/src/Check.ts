import * as Arr from 'effect/Array'
import * as Effect from 'effect/Effect'
import type * as Layer from 'effect/Layer'
import * as Random from 'effect/Random'
import type * as Schema from 'effect/Schema'
import { Broken, NeverHappened } from './Check.schema.js'
import type { Domain } from './Domain.js'
import { sayPlay } from './internal/plays.js'
import { tagsOf } from './internal/schema-tags.js'
import { searchOver } from './internal/search.js'
import type { Found } from './internal/search.js'
import { stageOf } from './internal/stage.js'
import type { Checked, Rules } from './internal/stage.js'
import { diceOf } from './internal/vary.js'
import { OutlineTypeId } from './Keeping.js'
import type { AnyState, Lifecycle, Of } from './Lifecycle.js'
import type { SchemaOf } from './Part.js'
import type { Store } from './Store.js'
import type { Tagged, TaggedSchema } from './TaggedData.js'

export { Broken, NeverHappened } from './Check.schema.js'

export interface Records {
  /** Every record of a lifecycle that was saved. */
  readonly all: <States extends AnyState, Command, Event, Refusals>(
    lifecycle: Lifecycle<States, Command, Event, Refusals>,
  ) => ReadonlyArray<{ readonly key: string; readonly state: Of<States> }>
  /** One record, in its first state when it was never saved. */
  readonly get: <States extends AnyState, Command, Event, Refusals>(
    lifecycle: Lifecycle<States, Command, Event, Refusals>,
    key: string,
  ) => Of<States>
}

export interface Step<Command, Event, Refusal> {
  readonly command: Command
  readonly events: ReadonlyArray<Event>
  readonly refusal: Refusal | undefined
  /** An event caused it; nobody asked for it. */
  readonly sent: boolean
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
  Happens,
  Failure,
  Services,
  DrawFailure,
> {
  readonly domain: Domain<Command, Event, Refusals, Happens, Failure, Services>
  /** Makes values of a schema. It comes from the test, because this library ships no generator. */
  readonly draw: <S extends Schema.Constraint>(schema: S) => Effect.Effect<ReadonlyArray<S['Type']>, DrawFailure>
  /** The commands people send. The others come only from events. */
  readonly asks: readonly [SchemaOf<Command>, ...ReadonlyArray<SchemaOf<Command>>]
  /** Holds after every save. */
  readonly always?: Readonly<Record<string, (seen: Seen<Command, Happens, Refusals[keyof Refusals]>) => boolean>>
  /** Holds once everything sent has run and a week has passed. */
  readonly atRest?: Readonly<Record<string, (rest: Rest<Command, Happens, Refusals[keyof Refusals]>) => boolean>>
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
  readonly draw: (schema: TaggedSchema) => Effect.Effect<ReadonlyArray<Tagged>, Tagged>
  readonly asks: ReadonlyArray<TaggedSchema>
  readonly runs?: number
  readonly steps?: number
  readonly seed?: string
  readonly store?: Layer.Layer<Store>
}

/** Plays many short and long sequences of commands on the real code, and fails with the shortest one that breaks a rule. */
export function run<
  Command,
  Event,
  Refusals,
  Happens,
  Failure,
  Services,
  DrawFailure = never,
>(
  options: Options<Command, Event, Refusals, Happens, Failure, Services, DrawFailure>,
): Effect.Effect<Report, Broken | NeverHappened | DrawFailure, Services>
export function run(
  { always = {}, asks, atRest = {}, domain, draw, runs = 10_000, seed = 'check', steps = 12, store }: ReflectedOptions,
): object {
  const stage = stageOf({ domain, rules: { always, atRest } })
  const { errors, events } = domain[OutlineTypeId]
  const declared = [...events, ...errors].flatMap(tagsOf)

  const tell = Effect.fnUntraced(function*({ fault, plays: found }: Found, again: typeof stage.replay) {
    const plays = yield* stage.shorten({ again, found, rule: fault.rule })
    const { fault: last } = yield* again(plays)
    return yield* Broken.make({
      seed,
      story: plays.map(sayPlay),
      ...last ?? {
        rule: 'the same commands give the same answers',
        issue: `"${fault.rule}" broke once, and not when the same commands were played again`,
      },
    })
  })

  return Effect.gen(function*() {
    const random = yield* Random.Random
    const made = yield* Effect.forEach(
      asks,
      (schema) => Effect.map(draw(schema), (values) => Arr.getSomes(values.map((value) => stage.write(value)))),
    )
    const search = searchOver({ dice: diceOf(() => random.nextDoubleUnsafe()), made, most: steps, stage })
    const missing = () => declared.filter((tag) => !search.met.has(tag))
    let count = 0
    while (count < runs || (missing().length > 0 && count < runs * 4)) {
      count += 1
      const found = yield* search.advance
      if (found !== undefined) return yield* tell(found, stage.replay)
    }
    if (missing().length > 0) return yield* NeverHappened.make({ tags: missing(), runs: count })
    if (store !== undefined) {
      const again = stage.replayOn(store)
      for (const plays of search.rarestPlays(ON_STORE)) {
        const { fault } = yield* again(plays)
        if (fault !== undefined) return yield* tell({ fault, plays }, again)
      }
    }
    return { rules: [...Object.keys(always), ...Object.keys(atRest)], runs: count, saves: search.saves(), seed }
  }).pipe(Random.withSeed(seed))
}
