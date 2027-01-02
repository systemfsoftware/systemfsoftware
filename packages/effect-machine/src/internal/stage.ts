import * as Cause from 'effect/Cause'
import * as Clock from 'effect/Clock'
import * as DateTime from 'effect/DateTime'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Exit from 'effect/Exit'
import type * as Layer from 'effect/Layer'
import * as Match from 'effect/Match'
import * as Option from 'effect/Option'
import * as Predicate from 'effect/Predicate'
import * as Ref from 'effect/Ref'
import * as Schema from 'effect/Schema'
import type { Records, Rest, Seen, Step } from '../Check.js'
import type * as Domain from '../Domain.js'
import { HandlingTypeId } from '../Handling.js'
import { OutlineTypeId } from '../Keeping.js'
import type { Outline } from '../Keeping.js'
import { deliver, handle, Store } from '../Store.js'
import type { Tagged } from '../TaggedData.js'
import { earOf, Hearing } from './hearing.js'
import type { Spoken } from './hearing.js'
import { isObject } from './json.js'
import { empty, storeIn } from './memory.js'
import type { Held } from './memory.js'
import { simpler } from './plays.js'
import type { Play, Request } from './plays.js'
import { tagsOf } from './schema-tags.js'
import { crashed, dueTime, nameOf, opening, worldOver } from './world.js'
import type { Saved, Scene } from './world.js'

/** @internal */
export type AnyStep = Step<Tagged, Tagged, Tagged>

/** @internal */
export interface Rules {
  readonly always: Readonly<Record<string, (seen: Seen<Tagged, Tagged, Tagged>) => boolean>>
  readonly atRest: Readonly<Record<string, (rest: Rest<Tagged, Tagged, Tagged>) => boolean>>
}

/** @internal */
export type Checked = Domain.Domain<
  Tagged,
  Tagged,
  Readonly<Record<string, Tagged>>,
  Domain.Happened<Tagged, Tagged>,
  Tagged,
  never
>

/** @internal */
export interface Fault {
  readonly rule: string
  readonly issue: string
}

/** @internal */
export interface Past {
  readonly plays: ReadonlyArray<Play>
  /** The commands that were asked and changed something. */
  readonly worked: ReadonlyArray<Schema.Json>
  readonly scene: Scene
  readonly now: number
}

/** @internal */
export interface Snapshot extends Past {
  readonly steps: ReadonlyArray<AnyStep>
  readonly held: Held
}

/** @internal */
export interface Happened {
  readonly saved: Saved
  readonly step: AnyStep
  readonly before: Snapshot
  readonly after: Snapshot
}

interface Run {
  readonly from?: Snapshot | undefined
  /** Names the plays one by one, and sees what is stored. */
  readonly next: (past: Past) => Play | undefined
  readonly onSave?: (happened: Happened) => void
}

interface Ended {
  readonly fault: Fault | undefined
  readonly plays: ReadonlyArray<Play>
  readonly steps: ReadonlyArray<AnyStep>
  readonly heardBy: ReadonlyMap<Play, ReadonlyArray<object>>
}

const WEEK = Duration.toMillis(Duration.weeks(1))
const MOST_TURNS = 200

const nothing: Snapshot = { now: 0, plays: [], worked: [], steps: [], scene: opening, held: empty }

// What the library itself says when a domain cannot go on. A refusal is an answer; these never are.
const wrong = ['IllegalState', 'IllegalStage', 'Unreadable', 'ReusedId', 'StoreUnavailable']

const faultIn = <A, E>({ exit, mayRefuse }: {
  readonly exit: Exit.Exit<A, E>
  readonly mayRefuse: boolean
}): Fault | undefined => {
  if (Exit.isSuccess(exit)) return undefined
  const error = Cause.squash(exit.cause)
  if (error === crashed) return undefined
  const tag = Predicate.hasProperty(error, '_tag') && Predicate.isString(error._tag) ? error._tag : ''
  return Cause.hasDies(exit.cause) || wrong.includes(tag) || !mayRefuse
    ? { rule: tag === '' ? 'the code throws' : tag, issue: Predicate.isError(error) ? error.message : tag }
    : undefined
}

function heardIn(heard: Saved['heard']): AnyStep['heard']
function heardIn(heard: Saved['heard']): object {
  return ({ schema }: { readonly schema: object }) => heard.get(schema)
}

const clockOver = (time: { now: number }): Clock.Clock => {
  const nanos = () => BigInt(time.now) * 1_000_000n
  return {
    currentTimeMillisUnsafe: () => time.now,
    currentTimeMillis: Effect.sync(() => time.now),
    currentTimeNanosUnsafe: nanos,
    currentTimeNanos: Effect.sync(nanos),
    monotonicTimeNanosUnsafe: nanos,
    monotonicTimeNanos: Effect.sync(nanos),
    sleep: (duration) =>
      Effect.sync(() => {
        time.now += Duration.toMillis(duration)
      }),
  }
}

// Every saved state is read once, when it is saved; the rules then look at what was read.
const viewer = (keeps: Outline['keeps']) => {
  const states = new WeakMap<object, Tagged>()
  const keepingOf = new Map(keeps.map(({ keeping, record }) => [record, keeping]))
  const allIn = (records: Scene['records'], lifecycle: object) =>
    keeps.filter((kept) => kept.lifecycle === lifecycle).flatMap(({ record }) =>
      [...records].flatMap(([name, stored]) => {
        const state = isObject(stored) && name.startsWith(nameOf({ record, key: '' })) ? states.get(stored) : undefined
        return state === undefined ? [] : [{ key: name.slice(record.length + 1), state }]
      })
    )
  function viewOf(records: Scene['records']): Records
  function viewOf(records: Scene['records']): object {
    return {
      all: (lifecycle: object) => allIn(records, lifecycle),
      get: (lifecycle: { readonly initial: Tagged }, key: string) =>
        allIn(records, lifecycle).find((each) => each.key === key)?.state ?? lifecycle.initial,
    }
  }
  const readAll = (batch: Saved['batch']): Option.Option<ReadonlyArray<Tagged>> =>
    Option.all(batch.writes.map(({ record, state: stored }) =>
      Option.fromUndefinedOr(keepingOf.get(record)).pipe(
        Option.flatMap((keeping) => Option.getSuccess(keeping.restore(stored))),
        Option.tap((state) => {
          if (isObject(stored)) states.set(stored, state)
          return Option.some(state)
        }),
      )
    ))
  return { readAll, viewOf }
}

/**
 * Plays sequences of commands on a domain and says what broke.
 *
 * @internal
 */
export const stageOf = (
  { domain, rules: { always, atRest }, spoken: spokenList }: {
    readonly domain: Checked
    readonly rules: Rules
    readonly spoken: ReadonlyArray<readonly [stage: object, spoken: Spoken]>
  },
) => {
  const spoken = new Map(spokenList)
  const { commands: taken, keeps } = domain[OutlineTypeId]
  const commands = Schema.toCodecJson(Schema.Union(taken))
  const readCommand = Schema.decodeOption(commands)
  const { readAll, viewOf } = viewer(keeps)
  const ask = handle(domain)
  const send = deliver(domain)
  const keepers = new Map(keeps.flatMap((kept) => kept.commands.flatMap(tagsOf).map((tag) => [tag, kept] as const)))

  const stepOf = (
    { now, saved: { after, batch, before, heard, sent } }: { readonly now: number; readonly saved: Saved },
  ): Option.Option<AnyStep> =>
    Option.gen(function*() {
      const command = yield* readCommand(batch.asked)
      const { answers } = yield* domain[HandlingTypeId](command)
      const answer = yield* Schema.decodeOption(answers)(batch.answer)
      yield* readAll(batch)
      const sends = yield* Option.all(batch.causes.map(({ command: caused, until }) =>
        Option.map(readCommand(caused), (read) => ({
          command: read,
          due: DateTime.makeUnsafe(Predicate.isTagged(until, 'At') ? until.time : now),
        }))
      ))
      return {
        command,
        sends,
        sent,
        heard: heardIn(heard),
        now: DateTime.makeUnsafe(now),
        before: viewOf(before),
        after: viewOf(after),
        ...Match.valueTags(answer, {
          Accepted: ({ events }) => ({ events, refusal: undefined }),
          Refused: ({ refusal }) => ({ events: [], refusal }),
        }),
      }
    })

  const perform = Effect.fnUntraced(function*(
    { from = nothing, next, onSave }: Run,
    { held, store: real }: { readonly store: Store['Service']; readonly held: () => Held },
  ) {
    const time = { now: from.now }
    let fault: Fault | undefined
    let { plays, steps, worked } = from
    let before: Snapshot = from
    const fresh: Array<Saved> = []
    const world = worldOver({ real, from: from.scene, saw: (saved) => fresh.push(saved) })
    const clock = clockOver(time)

    const heardBy = new Map<Play, ReadonlyArray<object>>()
    const noteHeard = (facts: object) => {
      const play = plays.at(-1)
      if (play !== undefined) heardBy.set(play, [...heardBy.get(play) ?? [], facts])
    }

    const settled = <A, E>({ effect, hears, mayRefuse }: {
      readonly mayRefuse: boolean
      readonly hears: number | undefined
      readonly effect: Effect.Effect<A, E, Store>
    }) => {
      const ear = earOf({ spoken, seed: hears, heardAll: hears === undefined ? () => undefined : noteHeard })
      return effect.pipe(
        Effect.provideService(Store, world.store),
        Effect.provideService(Clock.Clock, clock),
        Effect.provideService(Hearing, ear),
        Effect.exit,
        Effect.map((exit) => {
          fault ??= faultIn({ exit, mayRefuse })
        }),
      )
    }
    const asking = ({ command, hears, id }: Request) =>
      Option.match(readCommand(command), {
        onNone: () => Effect.void,
        onSome: (read) => settled({ hears, mayRefuse: true, effect: Effect.suspend(() => ask({ id, command: read })) }),
      })
    const sending = (hears: number | undefined) =>
      settled({ hears, mayRefuse: false, effect: Effect.suspend(() => send) })
    const dueAfter = (moment: number) =>
      Math.min(...[...world.scene().waiting.values()].map(dueTime).filter((each) => each > moment))

    const look = () => {
      const all = fresh.splice(0)
      const seen = all.flatMap((saved) =>
        Option.match(stepOf({ now: time.now, saved }), { onNone: () => [], onSome: (step) => [{ saved, step }] })
      )
      if (seen.length < all.length) {
        fault ??= { rule: 'what is saved can be read', issue: 'a saved row cannot be read back' }
      }
      seen.forEach(({ saved, step }) => {
        steps = [...steps, step]
        if (!step.sent && step.events.length > 0) worked = [...worked, saved.batch.asked]
        if (fault !== undefined) return
        const broken = Object.entries(always).find(([, holds]) => !holds({ ...step, steps }))
        if (broken !== undefined) fault = { rule: broken[0], issue: `does not hold after ${step.command._tag}` }
      })
      if (fault !== undefined || seen.length === 0) return
      const after: Snapshot = { now: time.now, plays, steps, worked, scene: world.scene(), held: held() }
      seen.forEach(({ saved, step }) => onSave?.({ saved, step, before, after }))
      before = after
    }
    const doing = Match.typeTags<Play>()({
      Ask: ({ asks, crash, first }) => {
        world.meet({ crash, first: first === undefined ? undefined : asking(first) })
        return asking(asks)
      },
      Deliver: ({ crash, hears, pick }) => {
        world.meet({ crash, pick })
        return sending(hears)
      },
      Wait: ({ hours }) =>
        Effect.sync(() => {
          const due = hours === undefined ? dueAfter(time.now) : time.now + Duration.toMillis(Duration.hours(hours))
          if (Number.isFinite(due)) time.now = due
        }),
    })
    const perhaps = Effect.fnUntraced(function*(play: Play) {
      plays = [...plays, play]
      yield* doing(play)
      look()
    })
    const upcoming = () => next({ now: time.now, plays, worked, scene: world.scene() })

    for (let play = upcoming(); play !== undefined && fault === undefined; play = upcoming()) yield* perhaps(play)
    const told = plays
    for (let turn = 0; fault === undefined && Number.isFinite(dueAfter(-1)); turn += 1) {
      if (dueAfter(-1) > time.now) yield* perhaps({ _tag: 'Wait' })
      const waiting = world.scene()
      yield* perhaps({ _tag: 'Deliver', pick: 0 })
      if (world.scene() === waiting) {
        fault ??= { rule: 'what is due is delivered', issue: 'the store gives out no command' }
      }
      if (turn > MOST_TURNS) {
        fault ??= { rule: 'the work ends', issue: 'commands keep causing commands' }
      }
    }
    if (fault === undefined) {
      time.now += WEEK
      const records = viewOf(world.scene().records)
      const broken = Object.entries(atRest).find(([, holds]) => !holds({ steps, records }))
      if (broken !== undefined) fault = { rule: broken[0], issue: 'does not hold once all work is done' }
    }
    return { fault, heardBy, plays: told, steps: steps.slice(from.steps.length) } satisfies Ended
  })

  const play = (run: Run): Effect.Effect<Ended> => {
    const ref = Ref.makeUnsafe((run.from ?? nothing).held)
    return perform(run, { store: storeIn(ref), held: () => Ref.getUnsafe(ref) })
  }

  const fromList = (plays: ReadonlyArray<Play>) => {
    const left = [...plays]
    return () => left.shift()
  }
  const replay = (plays: ReadonlyArray<Play>) => play({ next: fromList(plays) })
  const replayOn = (store: Layer.Layer<Store>) => (plays: ReadonlyArray<Play>): Effect.Effect<Ended> =>
    Store.use((real) => perform({ next: fromList(plays) }, { store: real, held: () => empty })).pipe(
      Effect.provide(store),
    )

  // Leaves plays out, then makes the rest simpler, for as long as the same rule still breaks.
  const shorten = Effect.fnUntraced(function*({ again, found, rule }: {
    readonly again: (plays: ReadonlyArray<Play>) => Effect.Effect<Ended>
    readonly found: ReadonlyArray<Play>
    readonly rule: string
  }) {
    let plays = found
    const breaks = (some: ReadonlyArray<Play>) => Effect.map(again(some), ({ fault }) => fault?.rule === rule)
    for (let size = Math.ceil(plays.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) {
      for (let at = plays.length - size; at >= 0; at -= 1) {
        const fewer = [...plays.slice(0, at), ...plays.slice(at + size)]
        if (!(yield* breaks(fewer))) continue
        plays = fewer
        at = Math.min(at, plays.length - size + 1)
      }
    }
    for (const [at, old] of [...plays.entries()].reverse()) {
      for (const swap of simpler(old)) {
        const other = [...plays.slice(0, at), ...swap, ...plays.slice(at + 1)]
        if (!(yield* breaks(other))) continue
        plays = other
        break
      }
    }
    return plays
  })

  // The record a command is about.
  const recordOf = (json: Schema.Json) =>
    Option.getOrUndefined(
      Option.flatMap(
        readCommand(json),
        (command) =>
          Option.map(
            Option.fromUndefinedOr(keepers.get(command._tag)),
            ({ keeping, record }) => ({ record, key: keeping.recordFor(command).name.key }),
          ),
      ),
    )

  return {
    accepts: (json: Schema.Json) => Option.isSome(readCommand(json)),
    hears: spoken.size > 0,
    play,
    recordOf,
    replay,
    replayOn,
    shorten,
    write: Schema.encodeOption(commands),
  }
}

/** @internal */
export type Stage = ReturnType<typeof stageOf>
