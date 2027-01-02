import * as Predicate from 'effect/Predicate'
import type * as Schema from 'effect/Schema'
import { isList, isObject } from './json.js'

/** @internal */
export interface Dice {
  readonly chance: (odds: number) => boolean
  readonly below: (limit: number) => number
  readonly pick: <A>(from: readonly [A, ...ReadonlyArray<A>]) => A
  readonly some: <A>(from: ReadonlyArray<A>) => A | undefined
}

/** @internal */
export interface Seen {
  /** The words each field has held. */
  readonly fields: ReadonlyMap<string, ReadonlySet<string>>
  readonly names: ReadonlyArray<string>
  readonly words: ReadonlyArray<string>
  readonly numbers: ReadonlyArray<number>
  /** Numbers where an answer changed. */
  readonly edges: ReadonlyArray<number>
}

/** @internal */
export const diceOf = (next: () => number): Dice => {
  const below = (limit: number) => Math.floor(next() * limit)
  return {
    chance: (odds) => next() < odds,
    below,
    pick: (from) => from[below(from.length)] ?? from[0],
    some: (from) => from[below(from.length)],
  }
}

/** @internal */
export const leavesOf =
  (into: { readonly words: Set<string>; readonly numbers: Set<number> }) => (json: Schema.Json): void => {
    if (Predicate.isString(json)) into.words.add(json)
    else if (Predicate.isNumber(json)) into.numbers.add(json)
    else if (isList(json)) json.forEach((each) => leavesOf(into)(each))
    else if (isObject(json)) {
      Object.entries(json).forEach(([key, each]) => {
        if (key !== '_tag') leavesOf(into)(each)
      })
    }
  }

const numberFrom = (dice: Dice, { edges, numbers }: Seen, made: number): number => {
  const some = () => dice.some(numbers) ?? made
  const edge = () => dice.some(edges) ?? some()
  const known = some()
  const round = 10 ** dice.below(7)
  return dice.pick([
    made,
    known,
    known,
    known + dice.pick([1, -1]),
    Math.abs(known - some()) + dice.below(2),
    edge(),
    edge(),
    Math.ceil(edge() / dice.pick([2, 3])),
    round + dice.pick([0, 1, -1]),
    dice.below(10 ** (1 + dice.below(6))),
  ])
}

const putAt = (json: Schema.JsonObject, key: string, next: Schema.Json): Schema.JsonObject =>
  Object.fromEntries([...Object.entries(json), [key, next]])

/**
 * Every number in a command, as a way to put another in its place.
 *
 * @internal
 */
export const numbersIn = (json: Schema.Json): ReadonlyArray<(next: number) => Schema.Json> => {
  if (Predicate.isNumber(json)) return [(next) => next]
  if (isList(json)) {
    return json.flatMap((each, at) =>
      numbersIn(each).map((put) => (next: number) => json.map((old, i) => i === at ? put(next) : old))
    )
  }
  return isObject(json)
    ? Object.entries(json).flatMap(([key, each]) =>
      numbersIn(each).map((put) => (next: number) => putAt(json, key, put(next)))
    )
    : []
}

/** @internal */
export const fieldsOf = (into: Map<string, Set<string>>) => (json: Schema.Json): void => {
  if (isList(json)) json.forEach((each) => fieldsOf(into)(each))
  else if (isObject(json)) {
    Object.entries(json).forEach(([key, each]) => {
      if (Predicate.isString(each) && key !== '_tag') into.set(key, (into.get(key) ?? new Set()).add(each))
      else fieldsOf(into)(each)
    })
  }
}

const wordFrom = (dice: Dice, { fields, names, words }: Seen, made: string, field: string): string => {
  const roll = dice.below(20)
  if (roll === 0) return made
  const same = [...fields.get(field) ?? []].slice(0, 4)
  if (roll > 9 && same.length > 0) return dice.some(same) ?? made
  const from = roll < 4 && words.length > 0 ? words : names
  return dice.some(from) ?? made
}

/**
 * Exchanges the words and numbers of a made command for ones this run has used, so that records meet.
 *
 * @internal
 */
export const vary = (
  { accepts, dice, json, odds, seen }: {
    /** How likely each word and number is to change. */
    readonly odds: number
    readonly dice: Dice
    readonly seen: Seen
    readonly json: Schema.Json
    readonly accepts: (json: Schema.Json) => boolean
  },
): Schema.Json => {
  const resize = (at: Schema.JsonArray, whole: (at: Schema.Json) => Schema.Json): Schema.JsonArray => {
    const one = dice.some(at)
    if (one === undefined || !dice.chance(0.3)) return at
    const next = dice.chance(0.3)
      ? at.slice(0, dice.below(at.length))
      : [...at, ...Array.from({ length: 1 + dice.below(12) }, () => one)]
    return accepts(whole(next)) ? next : at
  }
  const walk = (at: Schema.Json, field: string, whole: (at: Schema.Json) => Schema.Json): Schema.Json => {
    if (Predicate.isString(at) || Predicate.isNumber(at)) {
      if (!dice.chance(odds)) return at
      const next = Predicate.isNumber(at)
        ? numberFrom(dice, seen, at)
        : wordFrom(dice, seen, at, field)
      return next !== at && accepts(whole(next)) ? next : at
    }
    if (isList(at)) {
      const list = resize(at, whole)
      return list.reduce<ReadonlyArray<Schema.Json>>(
        (done, each, index) =>
          done.map((old, i) =>
            i === index ? walk(each, field, (next) => whole(done.map((o, j) => j === index ? next : o))) : old
          ),
        list,
      )
    }
    if (isObject(at)) {
      return Object.entries(at).reduce<Schema.JsonObject>(
        (done, [key, each]) =>
          key === '_tag' ? done : putAt(done, key, walk(each, key, (next) => whole(putAt(done, key, next)))),
        at,
      )
    }
    return at
  }
  return walk(json, '', (at) => at)
}
