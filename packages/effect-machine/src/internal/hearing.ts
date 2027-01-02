import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Random from 'effect/Random'
import * as Schema from 'effect/Schema'
import type { FactsSchema } from '../Process.js'
import type { Tagged } from '../TaggedData.js'
import { isList, isObject } from './json.js'
import { diceOf, leavesOf, vary } from './vary.js'
import type { Dice } from './vary.js'

/** @internal */
export interface Gathered {
  readonly stage: object
  readonly input: Tagged
  readonly facts: object
}

/** @internal */
export interface Ear {
  readonly hear: (gathered: Gathered) => Effect.Effect<object>
  readonly handOver: () => ReadonlyMap<object, object>
}

/** @internal */
export const Hearing = Context.Reference<Ear>('@systemfsoftware/effect-machine/Hearing', {
  defaultValue: () => ({ hear: ({ facts }) => Effect.succeed(facts), handOver: () => new Map() }),
})

/** @internal */
export interface Spoken {
  readonly write: (facts: object) => Option.Option<Schema.Json>
  readonly read: (json: Schema.Json) => Option.Option<object>
  readonly made: ReadonlyArray<Schema.Json>
}

/** @internal */
export const spokenOf = ({ facts, made }: { readonly facts: FactsSchema; readonly made: ReadonlyArray<object> }) => {
  const codec = Schema.toCodecJson(facts)
  const write = Schema.encodeOption(codec)
  const spoken: Spoken = {
    write,
    read: Schema.decodeOption(codec),
    made: made.flatMap((value) => Option.toArray(write(value))),
  }
  return spoken
}

const textsIn = (json: Schema.Json): ReadonlyArray<string> => {
  if (Predicate.isString(json)) return [json]
  if (isList(json)) return json.flatMap(textsIn)
  return isObject(json) ? Object.entries(json).flatMap(([key, each]) => [key, ...textsIn(each)]) : []
}

interface Mixing {
  readonly dice: Dice
  readonly odds: number
  readonly words: ReadonlyArray<string>
}

const mix = ({ dice, odds, words }: Mixing) => {
  const resized = (at: Schema.JsonArray, other: Schema.JsonArray): Schema.JsonArray =>
    dice.pick([
      at.filter(() => dice.chance(0.5)),
      [...at, ...Option.toArray(Option.fromUndefinedOr(dice.some(words)))],
      [...at, ...other.slice(0, 1)],
      other,
    ])
  const entries = (at: Schema.JsonObject, other: Schema.JsonObject): Schema.JsonObject => {
    const values = [...Object.values(at), ...Object.values(other)]
    const word = dice.some(words)
    const value = dice.some(values)
    const added = word === undefined || value === undefined ? [] : [[word, value] as const]
    return Object.fromEntries([...Object.entries(at).filter(() => dice.chance(0.5)), ...added])
  }
  const walk = (at: Schema.Json, other: Schema.Json): Schema.Json => {
    if (isObject(at) && isObject(other)) {
      const sameKeys = Object.keys(at).every((key) => key in other) && Object.keys(other).every((key) => key in at)
      const walked = Object.fromEntries(Object.entries(at).map(([key, each]) => [key, walk(each, other[key] ?? each)]))
      return !sameKeys && dice.chance(odds) ? entries(walked, other) : walked
    }
    if (!dice.chance(odds)) return at
    return isList(at) && isList(other) ? resized(at, other) : other
  }
  return walk
}

const TRIES = 4

const otherFacts = ({ dice, gathered: { facts, input }, spoken: { made, read, write } }: {
  readonly dice: Dice
  readonly gathered: Gathered
  readonly spoken: Spoken
}): object => {
  const json = Option.getOrUndefined(write(facts))
  if (json === undefined) return facts
  const asked = Schema.encodeUnknownOption(Schema.Json)(input).pipe(Option.getOrNull)
  const words = [...new Set([...textsIn(asked), ...textsIn(json)])]
  const numbers = new Set<number>()
  leavesOf({ words: new Set(), numbers })(json)
  const accepts = (each: Schema.Json) => Option.isSome(read(each))
  const odds = dice.pick([0.2, 0.5, 1])
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const mixed = mix({ dice, odds, words })(json, dice.some(made) ?? json)
    const other = vary({
      accepts,
      dice,
      json: accepts(mixed) ? mixed : json,
      odds: dice.pick([0, 0.1, 0.5]),
      seen: { edges: [], fields: new Map(), names: words, numbers: [...numbers], words },
    })
    const known = read(other)
    if (Option.isSome(known)) return known.value
  }
  return facts
}

/** @internal */
export const earOf = (
  { heardAll, seed, spoken }: {
    readonly spoken: ReadonlyMap<object, Spoken>
    readonly seed: number | undefined
    readonly heardAll: (facts: object) => void
  },
): Ear => {
  let heard = new Map<object, object>()
  return {
    handOver: () => {
      const handed = heard
      heard = new Map()
      return handed
    },
    hear: Effect.fnUntraced(function*(gathered) {
      const known = spoken.get(gathered.stage)
      const random = yield* Random.Random.pipe(Random.withSeed(`${seed} ${heard.size}`))
      const facts = seed === undefined || known === undefined
        ? gathered.facts
        : otherFacts({ dice: diceOf(() => random.nextDoubleUnsafe()), gathered, spoken: known })
      heard.set(gathered.stage, facts)
      heardAll(facts)
      return facts
    }),
  }
}
