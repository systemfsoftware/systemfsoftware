import * as Effect from 'effect/Effect'
import * as Predicate from 'effect/Predicate'
import type * as Schema from 'effect/Schema'
import { isList, isObject, tagIn } from './json.js'
import type { Play, Request } from './plays.js'
import type { Fault, Happened, Past, Snapshot, Stage } from './stage.js'
import { fieldsOf, leavesOf, numbersIn, vary } from './vary.js'
import type { Dice } from './vary.js'
import { dueTime, nameOf } from './world.js'
import type { Crash } from './world.js'

/** @internal */
export interface Found {
  readonly plays: ReadonlyArray<Play>
  readonly fault: Fault
}

interface Place {
  snapshot: Snapshot
  met: number
  started: number
}

// The kind of a stored state: its tags, which fields are empty, and how large its numbers are.
const shapeOf = (json: Schema.Json): string => {
  if (Predicate.isNumber(json)) return `${Math.sign(json) * Math.ceil(Math.log10(Math.abs(json) + 1))}`
  if (Predicate.isString(json)) return json === '' ? 'empty' : 'text'
  if (isList(json)) return `${Math.min(json.length, 3)}`
  return isObject(json)
    ? Object.entries(json).map(([key, each]) => key === '_tag' ? tagIn(json) : shapeOf(each)).join()
    : `${json}`
}

// The same, and of its numbers only which are zero.
const roughly = (json: Schema.Json): string => shapeOf(json).replaceAll(/[1-9]\d*/g, 'n')

// How long a sequence may get and still be gone on from.
const LONGEST = 60

const MOST_PAIRED = 6

const SIZES = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000]

/**
 * Plays random sequences and goes on from the places that were reached least, so that rare states are reached at all.
 *
 * @internal
 */
export const searchOver = (
  { dice, examples, made, most, stage: { accepts, hears, play, recordOf } }: {
    readonly dice: Dice
    readonly examples: ReadonlyArray<Schema.Json>
    /** For each command people ask, some made values of it. */
    readonly made: ReadonlyArray<ReadonlyArray<Schema.Json>>
    /** The most plays one run adds. */
    readonly most: number
    readonly stage: Stage
  },
) => {
  const met = new Set<string>()
  const places = new Map<string, Place>()
  const states: Array<Place> = []
  const underway: Array<Place> = []
  const edges = new Set<number>()
  const answered = new Map<string, number>()
  const probes: Array<{ readonly from: Snapshot; readonly command: Schema.Json }> = []
  let asked = 0
  let saves = 0

  const requestOf = (command: Schema.Json): Request => {
    asked += 1
    return { id: `${asked}`, command }
  }

  const otherAnswers = () => hears && dice.chance(0.5) ? dice.below(2 ** 31) : undefined

  const note = (kind: string, snapshot: Snapshot, list: Array<Place>) => {
    const known = places.get(kind)
    if (known === undefined) {
      const place = { snapshot, met: 1, started: 0 }
      places.set(kind, place)
      list.push(place)
      return
    }
    known.met += 1
    // Not only the shortest way here: an account with money and one without are the same place to get to.
    const shorter = snapshot.plays.length < known.snapshot.plays.length
    if (shorter || (snapshot.plays.length < LONGEST && dice.chance(0.2))) known.snapshot = snapshot
  }

  const onSave = ({ after, before, saved: { after: records, batch, before: stored }, step }: Happened) => {
    const said = (step.refusal === undefined ? step.events : [step.refusal]).map(({ _tag }) => _tag)
    said.forEach((tag) => met.add(tag))
    saves += 1

    // Probed the first time an answer is given in a state, then the 2nd, 4th and 8th: each from another place.
    if (!step.sent) {
      const kind = [
        step.command._tag,
        ...said,
        ...batch.writes.map((write) => tagIn(stored.get(nameOf(write)) ?? null)),
      ].join()
      const times = (answered.get(kind) ?? 0) + 1
      answered.set(kind, times)
      if (Number.isInteger(Math.log2(times))) probes.push({ from: before, command: batch.asked })
    }

    const left = batch.writes.map((write) => shapeOf(records.get(nameOf(write)) ?? null))
    note([step.command._tag, ...said, ...left].join(), after, states)
    const coming = new Set([...after.scene.waiting.values()].flatMap(({ command }) => {
      const name = recordOf(command)
      return name === undefined
        ? []
        : [`${tagIn(command)} to ${roughly(after.scene.records.get(nameOf(name)) ?? null)}`]
    }))
    const facts = [...coming].sort().slice(0, MOST_PAIRED)
    facts.forEach((one, at) => {
      note(one, after, underway)
      facts.slice(at + 1).forEach((other) => note(`${one} and ${other}`, after, underway))
    })
  }

  const rarest = (list: ReadonlyArray<Place>): Place | undefined => {
    const cost = ({ met: times, started }: Place) => times + started * 4
    return Array.from({ length: 8 }, () => dice.some(list)).reduce((best, each) =>
      best === undefined || (each !== undefined && cost(each) < cost(best)) ? each : best
    )
  }

  const startingPlace = (): Place | undefined => {
    const roll = dice.below(10)
    if (roll < 2) return undefined
    if (roll < 5 && underway.length > 0) return rarest(underway)
    return roll < 7 ? dice.some(states.slice(-40)) : rarest(states)
  }

  const askOf = ({ plays, scene: { records, waiting }, worked }: Past): Request => {
    const names = new Set(['a', 'b', 'c'])
    const seen = { words: new Set<string>(), numbers: new Set<number>() }
    records.forEach((json, name) => {
      names.add(name.slice(name.indexOf('\n') + 1))
      leavesOf(seen)(json)
    })
    const fields = new Map<string, Set<string>>()
    plays.forEach((past) => {
      if (Predicate.isTagged(past, 'Ask')) fieldsOf(fields)(past.asks.command)
    })
    waiting.forEach(({ command }) => fieldsOf(fields)(command))
    examples.forEach(fieldsOf(fields))
    // Half the time about a record that a waiting command is on its way to: bugs live in what happens in between.
    const coming = dice.chance(0.5) ? dice.some([...waiting.values()]) : undefined
    const meets = coming === undefined ? undefined : recordOf(coming.command)?.key
    const example = examples.length > 0 && dice.chance(0.6) ? dice.some(examples) : undefined
    const again = example === undefined && dice.chance(0.2) ? dice.some(worked) : undefined
    const odds = example === undefined ? 1 : dice.pick([0, 0.05, 0.3])
    const command = vary({
      accepts,
      dice,
      json: example ?? again ?? dice.some(dice.some(made) ?? []) ?? null,
      odds: again === undefined ? odds : 0.3,
      seen: {
        edges: [...edges],
        fields: meets === undefined ? fields : new Map(),
        names: meets === undefined ? [...names].slice(0, 5) : [meets],
        numbers: [...seen.numbers],
        words: [...seen.words],
      },
    })
    return { ...requestOf(command), hears: otherAnswers() }
  }

  const crash = (): Crash | undefined => dice.chance(0.08) ? dice.pick(['before', 'after']) : undefined

  const chooser = () => {
    const repeats: Array<Play> = []
    let left = 1 + dice.below(most)
    return (past: Past): Play | undefined => {
      left -= 1
      if (left < 0) return undefined
      const { now, plays, scene: { waiting }, worked } = past
      const due = [...waiting.values()].filter((each) => dueTime(each) <= now).length
      if (due > 0 && dice.chance(0.5)) {
        return { _tag: 'Deliver', pick: dice.below(due + 1), crash: crash(), hears: otherAnswers() }
      }
      const command = repeats.length === 0 && dice.chance(0.2) ? dice.some(worked.slice(-6)) : undefined
      if (command !== undefined) {
        const times = 1 + dice.below(3)
        repeats.push(...Array.from({ length: times }, (): Play => ({ _tag: 'Ask', asks: requestOf(command) })))
      }
      const repeat = repeats.pop()
      if (repeat !== undefined) return repeat
      if (waiting.size > due && dice.chance(due === 0 ? 0.15 : 0.1)) return { _tag: 'Wait' }
      if (plays.length > 0 && dice.chance(0.04)) return { _tag: 'Wait', hours: dice.pick([1, 24]) }
      return {
        _tag: 'Ask',
        asks: askOf(past),
        crash: crash(),
        first: dice.chance(0.1) ? askOf(past) : undefined,
      }
    }
  }

  const once = (from: Snapshot, command: Schema.Json) => {
    const only: Array<Play> = [{ _tag: 'Ask', asks: requestOf(command) }]
    return play({ from, onSave, next: () => only.pop() })
  }

  // For each number of a command, finds where the answer changes, and plays the numbers on both sides.
  const probe = Effect.fnUntraced(function*(
    { command, from }: { readonly command: Schema.Json; readonly from: Snapshot },
  ) {
    for (const put of numbersIn(command)) {
      const unit = [0.01, 1.01, 10.01].some((value) => accepts(put(value))) ? 100 : 1
      const answerTo = Effect.fnUntraced(function*(count: number) {
        const json = put(count / unit)
        if (!accepts(json)) return { said: 'not a command', found: undefined }
        const { fault, plays, steps } = yield* once(from, json)
        const said = steps.map(({ events, refusal }) => refusal?._tag ?? events.map(({ _tag }) => _tag).join()).join(
          ';',
        )
        return { said, found: fault === undefined ? undefined : { fault, plays } }
      })
      let low = 0
      let lowest = yield* answerTo(low)
      for (const size of SIZES) {
        const high = size * unit
        const highest = yield* answerTo(high)
        if (highest.said !== lowest.said) {
          let under = low
          let over = high
          while (over - under > 1) {
            const middle = Math.floor((under + over) / 2)
            const { found, said } = yield* answerTo(middle)
            if (found !== undefined) return found
            if (said === lowest.said) under = middle
            else over = middle
          }
          edges.add(under / unit).add(over / unit)
        }
        const found = lowest.found ?? highest.found
        if (found !== undefined) return found
        low = high
        lowest = highest
      }
    }
    return undefined
  })

  // One more sequence, and the probes it gives rise to.
  const advance: Effect.Effect<Found | undefined> = Effect.gen(function*() {
    const place = startingPlace()
    if (place !== undefined) place.started += 1
    const { fault, plays } = yield* play({ from: place?.snapshot, onSave, next: chooser() })
    if (fault !== undefined) return { fault, plays }
    for (let each = probes.shift(); each !== undefined; each = probes.shift()) {
      const found = yield* probe(each)
      if (found !== undefined) return found
    }
    return undefined
  })

  // The sequences that led to the places met least.
  const rarestPlays = (count: number): ReadonlyArray<ReadonlyArray<Play>> =>
    [...places.values()].sort((one, other) => one.met - other.met).slice(0, count).map(({ snapshot }) => snapshot.plays)

  return { advance, met, rarestPlays, saves: () => saves }
}
