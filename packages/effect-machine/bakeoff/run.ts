import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import * as NodeServices from '@effect/platform-node/NodeServices'
import * as Command from 'effect/cli/Command'
import * as Flag from 'effect/cli/Flag'
import * as Console from 'effect/Console'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Option from 'effect/Option'
import * as Path from 'effect/Path'
import * as ChildProcess from 'effect/process/ChildProcess'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'
import { Answers, ContestBroken, KnownBugs, type Level, PlantDoesNotFit, TsConfig, UnseenBugs } from './bugs.schema.ts'
import type { CannotBeWritten, Edit } from './edit.ts'
import { PLANTS } from './plants.ts'
import { PLANTS as KNOWN } from './practice-plants.ts'

type DomainName = typeof UnseenBugs.Type[number]['domain']
type Answer = typeof Answers.Type['answers'][number]
type Result = Omit<Answer, 'id'>
type List = 'unseen' | 'practice'
type Opponent = 'live' | 'recorded'

const LEVELS: ReadonlyArray<Level> = ['typing', 'check', 'never']
const DOMAINS: ReadonlyArray<DomainName> = ['bank', 'order-taking']
const STORES = ['memory', 'postgres', 'durable-object']
const AT_LEAST = Duration.minutes(10)

// A refusal by the types, and not a file that is missing, a setting that is wrong or an edit that does not parse.
const refusedByTypes = (said: string) => {
  const codes = [...said.matchAll(/\): error TS(\d+):/g)].map(([, code]) => Number(code))
  return codes.length > 0 && codes.every((code) => code >= 2000 && (code < 5000 || code >= 7000) && code !== 2307)
}

const sha256 = (text: string) =>
  Effect.map(
    Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    (bytes) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join(''),
  )

const contest = Effect.fnUntraced(function*({ jobs, list, only, opponent }: {
  readonly jobs: number
  readonly list: List
  readonly only: string
  readonly opponent: Opponent
}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const here = yield* path.fromFileUrl(new URL('.', import.meta.url))
  const bugs = list === 'unseen'
    ? yield* Schema.decodeEffect(UnseenBugs)(yield* fs.readFileString(path.join(here, 'unseen-bugs.json')))
    : (yield* Schema.decodeEffect(KnownBugs)(yield* fs.readFileString(path.join(here, 'bugs.json')))).bugs
      .map(({ bug, domain, id }) => ({ id, domain, title: bug }))
  const plants = new Map((list === 'unseen' ? PLANTS : KNOWN).map((plant) => [plant.id, plant]))
  const wrong = [
    ...plants.size === bugs.length && bugs.every(({ id }) => plants.has(id)) ? [] : ['a bug has no plant, or two'],
    ...[...plants.values()].flatMap(({ domain, id, ours }) =>
      [ours, domain].flatMap((edits) =>
        'because' in edits || edits.length > 0 && edits.every(({ find, put }) => find !== put)
          ? []
          : [`the plant of ${id} changes nothing`]
      )
    ),
  ]
  if (wrong.length > 0) return yield* ContestBroken.make({ reasons: wrong })
  const nothing: CannotBeWritten = { because: 'no plant' }
  const editsFor = (id: string) => plants.get(id) ?? { id, ours: nothing, domain: nothing }

  const sides = {
    ours: {
      home: here,
      parts: ['effect-machine', 'settings.ts', 'play.ts'],
      tsc: path.join(here, '../node_modules/.bin/tsc'),
      tsconfig: { extends: '../../../tsconfig.bakeoff.json', include: ['effect-machine', 'settings.ts'] },
    },
    domain: {
      home: path.join(here, 'alchemy-domain'),
      parts: ['bank', 'order-taking', 'bank.check.ts', 'order.check.ts', 'play.ts'],
      tsc: path.join(here, 'alchemy-domain/node_modules/.bin/tsc'),
      tsconfig: { extends: '../../tsconfig.json', include: ['bank', 'order-taking', '*.check.ts'] },
    },
  }

  const run = ({ args, command }: { readonly command: string; readonly args: ReadonlyArray<string> }) =>
    Effect.scoped(Effect.gen(function*() {
      const child = yield* ChildProcess.make(command, args)
      const [said, warned] = yield* Effect.all(
        [child.stdout, child.stderr].map((out) => out.pipe(Stream.decodeText(), Stream.mkString)),
        { concurrency: 2 },
      )
      return { code: yield* child.exitCode, said: (said ?? '').trim(), warned: (warned ?? '').trim() }
    }))

  const plant = ({ copy, edit: { file, find, put }, id }: {
    readonly id: string
    readonly copy: string
    readonly edit: Edit
  }) =>
    Effect.gen(function*() {
      const at = path.join(copy, file)
      const text = yield* fs.readFileString(at)
      const times = text.split(find).length - 1
      if (times !== 1) return yield* PlantDoesNotFit.make({ id, file, times })
      yield* fs.writeFileString(at, text.replace(find, () => put))
    })

  const answersAt = path.join(sides.domain.home, 'answers', `${list}.json`)
  const reportsAt = path.join(sides.domain.home, 'answers', list)
  const askedOf = Effect.gen(function*() {
    const { home, parts, tsconfig } = sides.domain
    const listed = yield* Effect.forEach(
      ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', ...parts],
      (part) =>
        Effect.gen(function*() {
          const file = path.join(home, part)
          if ((yield* fs.stat(file)).type === 'File') return [part]
          return (yield* fs.readDirectory(file, { recursive: true })).map((inside) => path.join(part, inside))
        }),
    )
    const texts = yield* Effect.forEach(
      listed.flat().filter((file) => path.extname(file) !== '').sort(),
      (file) => Effect.map(fs.readFileString(path.join(home, file)), (text) => `${file}\n${text}`),
    )
    const settings = [...tsconfig.include, tsconfig.extends, Duration.format(AT_LEAST)].join('\n')
    const edits = bugs.map(({ domain, id }) => {
      const planted = editsFor(id).domain
      return [
        id,
        domain,
        ...'because' in planted ? [planted.because] : planted.flatMap(({ file, find, put }) => [file, find, put]),
      ].join('\n')
    })
    return yield* sha256([settings, ...texts, ...edits].join('\n\n'))
  })

  const play = Effect.fnUntraced(function*(
    { args, edits, id, limit, side }: {
      readonly id: string
      readonly side: keyof typeof sides
      readonly edits: ReadonlyArray<Edit> | CannotBeWritten
      readonly args: ReadonlyArray<string>
      readonly limit: Duration.Duration
    },
  ) {
    if ('because' in edits) return { level: 'cannot be written', said: edits.because, seconds: 0 } satisfies Result
    const { home, parts, tsc, tsconfig } = sides[side]
    const copy = path.join(home, '__tmp__', id)
    yield* fs.makeDirectory(copy, { recursive: true })
    yield* Effect.forEach(parts, (part) => fs.copy(path.join(home, part), path.join(copy, part)))
    yield* fs.writeFileString(path.join(copy, 'tsconfig.json'), yield* Schema.encodeEffect(TsConfig)(tsconfig))
    yield* Effect.forEach(edits, (edit) => plant({ id, copy, edit }))

    const [took, result] = yield* Effect.timed(Effect.gen(function*() {
      const typed = yield* run({ command: tsc, args: ['-p', copy, '--noEmit', '--pretty', 'false'] })
      if (typed.code !== 0) {
        const [first] = typed.said.split('\n')
        return refusedByTypes(typed.said)
          ? { level: 'typing' as const, said: first ?? '' }
          : { level: 'broken run' as const, said: `tsc ended with ${typed.code}: ${first} ${typed.warned}` }
      }
      const played = yield* run({ command: 'node', args: [path.join(copy, 'play.ts'), ...args] }).pipe(
        Effect.timeoutOption(limit),
      )
      const { code, said, warned } = Option.match(played, {
        onNone: () => ({ code: 0, said: `no answer in ${Duration.format(limit)}`, warned: '' }),
        onSome: (out) => out,
      })
      if (code !== 0) return { level: 'broken run' as const, said: `play ended with ${code}: ${said} ${warned}` }
      if (said.startsWith('Found')) return { level: 'check' as const, said }
      const proverGaveUp = side === 'domain' && !said.startsWith('Passed')
      return { level: proverGaveUp ? 'inconclusive' as const : 'never' as const, said }
    }))
    const done: Result = { ...result, seconds: Math.round(Duration.toSeconds(took)) }
    yield* Console.log(`${id} ${side}: ${done.level} after ${done.seconds} s: ${done.said.slice(0, 200)}`)
    return done
  })

  const unbroken = [
    ...DOMAINS.flatMap((domain) =>
      STORES.map((store) => ({ id: `unbroken-${domain}-${store}`, side: 'ours' as const, args: [domain, store] }))
    ),
    ...DOMAINS.map((domain) => ({ id: `unbroken-${domain}`, side: 'domain' as const, args: [domain] })),
  ].filter(({ side }) => only === '' && (side === 'ours' || opponent === 'live'))
  const planted = bugs
    .filter(({ id }) => only === '' || only.split(',').includes(id))
    .map((bug) => ({ bug, edits: editsFor(bug.id) }))

  yield* Effect.forEach(
    Object.values(sides),
    ({ home }) => fs.remove(path.join(home, '__tmp__'), { recursive: true, force: true }),
  )
  yield* fs.copy(path.join(here, '../lib'), path.join(here, '__tmp__/lib'))

  const passedIn = (answers: ReadonlyArray<Answer>) =>
    DOMAINS.filter((domain) => answers.some(({ id, said }) => id === `unbroken-${domain}` && said.startsWith('Passed')))
  const withoutPass = (answers: ReadonlyArray<Answer>) =>
    DOMAINS.filter((domain) => !passedIn(answers).includes(domain))
      .map((domain) => `${domain} without a bug does not pass on Alchemy Domain`)
  const asked = yield* askedOf
  const recorded = opponent === 'live'
    ? []
    : yield* Effect.gen(function*() {
      const { answers, asked: before } = yield* Schema.decodeEffect(Answers)(yield* fs.readFileString(answersAt))
      if (before !== asked) {
        return yield* ContestBroken.make({
          reasons: [
            `the recorded answers of Alchemy Domain are to ${before}, not ${asked}; run again with --opponent live`,
          ],
        })
      }
      const unproved = withoutPass(answers)
      return unproved.length > 0 ? yield* ContestBroken.make({ reasons: unproved }) : answers
    })
  const answerTo = (id: string) => {
    const found = recorded.find((answer) => answer.id === id)
    return found === undefined ? PlantDoesNotFit.make({ id, file: answersAt, times: 0 }) : Effect.succeed(found)
  }

  const passes = yield* Effect.forEach(
    unbroken,
    (each) =>
      Effect.map(play({ ...each, edits: [], limit: Duration.hours(1) }), ({ said, seconds }) => ({
        ...each,
        passed: said.startsWith('Passed'),
        said,
        seconds,
      })),
    { concurrency: jobs },
  )
  const limitFor = ({ domain, side }: { readonly domain: DomainName; readonly side: keyof typeof sides }) => {
    const alone = passes.find(({ args, side: of }) => of === side && args[0] === domain)?.seconds ?? 0
    return Duration.max(AT_LEAST, Duration.seconds(alone * 3))
  }
  const measured = yield* Effect.forEach(planted, ({ bug, edits }) =>
    Effect.all({
      ours: play({
        id: bug.id,
        side: 'ours',
        edits: edits.ours,
        args: [bug.domain],
        limit: limitFor({ domain: bug.domain, side: 'ours' }),
      }),
      domain: opponent === 'recorded' ? answerTo(bug.id) : play({
        id: bug.id,
        side: 'domain',
        edits: edits.domain,
        args: [bug.domain],
        limit: limitFor({ domain: bug.domain, side: 'domain' }),
      }),
    }, { concurrency: 2 }).pipe(Effect.map((results) => ({ bug, ...results }))), { concurrency: Math.ceil(jobs / 2) })

  const unbrokenAnswers = opponent === 'live'
    ? passes.filter(({ side }) => side === 'domain')
      .map(({ id, said, seconds }): Answer => ({ id, level: 'never', said, seconds }))
    : recorded
  const broken = [
    ...only === '' ? withoutPass(unbrokenAnswers) : [],
    ...measured.flatMap(({ bug, domain, ours }) =>
      [ours, domain].filter(({ level }) => level === 'broken run').map(({ said }) => `${bug.id}: ${said}`)
    ),
  ]
  if (broken.length > 0) return yield* ContestBroken.make({ reasons: broken })
  const rows = measured
  const comparable = rows.filter(({ domain, ours }) => LEVELS.includes(domain.level) && LEVELS.includes(ours.level))

  if (opponent === 'live' && only === '') {
    yield* fs.makeDirectory(reportsAt, { recursive: true })
    const answers = [...unbrokenAnswers, ...measured.map(({ bug: { id }, domain }) => ({ ...domain, id }))]
    yield* fs.writeFileString(answersAt, yield* Schema.encodeEffect(Answers)({ asked, answers }))
    yield* Effect.forEach(answers, ({ id }) =>
      Effect.gen(function*() {
        const report = path.join(sides.domain.home, '__tmp__', id, 'report.txt')
        if (yield* fs.exists(report)) yield* fs.copyFile(report, path.join(reportsAt, `${id}.txt`))
      }))
  }

  const rank = ({ level }: Result) => LEVELS.indexOf(level)
  const count = (when: (row: typeof rows[number]) => boolean) => rows.filter(when).length
  const shipped = yield* fs.readFileString(path.join(here, '../dist/index.mjs'))
  const coreImports = [
    ...new Set(
      [...shipped.matchAll(/^(?:import|export)\b[^;"']*?["']((?:@[^/"']+\/)?[^/"']+)/gm)].map(([, name]) => name),
    ),
  ]
  const falseAlarms = passes.filter(({ passed }) => !passed).map(({ id }) => id)
  const later = comparable.filter(({ domain, ours }) => rank(ours) > rank(domain)).length
  const storesPassed = STORES.filter((store) =>
    DOMAINS.every((domain) => passes.some(({ id, passed }) => passed && id === `unbroken-${domain}-${store}`))
  )

  yield* Console.log([
    '| bug | what was planted | effect-machine | Alchemy Domain |',
    '| --- | --- | --- | --- |',
    ...rows.map(({ bug, domain, ours }) =>
      `| ${bug.id} | ${bug.title} | ${ours.level}, ${ours.seconds} s | ${domain.level}, ${domain.seconds} s |`
    ),
  ].join('\n'))
  yield* Console.log([
    `${list === 'unseen' ? 'BAKEOFF' : 'PRACTICE'} bugs=${rows.length}`,
    `never_caught=${count(({ ours }) => ours.level === 'never')}`,
    `later_than_domain=${later}`,
    `false_alarms=${falseAlarms.length}`,
    `earlier=${comparable.filter(({ domain, ours }) => ours.level === 'typing' && domain.level === 'check').length}`,
    `domains=${[...new Set(rows.map(({ bug }) => bug.domain))].sort().reverse().join(',')}`,
    `stores=${storesPassed.join(',')}`,
    `domain_ran=${passedIn(unbrokenAnswers).length === DOMAINS.length ? 'prover' : 'nothing'}`,
    `domain_ahead=${later}`,
    `core_imports=${coreImports.join(',')}`,
    `opponent_source=${opponent === 'live' ? 'live_prover' : 'cached_verified'}`,
    `inconclusive=${count(({ domain }) => domain.level === 'inconclusive')}`,
    `not_written=${count(({ domain, ours }) => [domain.level, ours.level].includes('cannot be written'))}`,
  ].join(' '))

  const reasons = [
    ...falseAlarms.map((id) => `${id} does not pass`),
    ...rows.filter(({ ours }) => ours.level === 'never').map(({ bug }) => `${bug.id} was not caught`),
    ...comparable.filter(({ domain, ours }) => rank(ours) > rank(domain)).map(({ bug }) =>
      `${bug.id} was caught later`
    ),
  ]
  if (reasons.length > 0) return yield* ContestBroken.make({ reasons })
})

const command = Command.make('bakeoff', {
  jobs: Flag.Int('jobs').pipe(Flag.withDefault(4)),
  list: Flag.Literals('list', ['unseen', 'practice']).pipe(Flag.withDefault('unseen' as const)),
  only: Flag.String('only').pipe(Flag.withDefault('')),
  opponent: Flag.Literals('opponent', ['recorded', 'live']).pipe(Flag.withDefault('recorded' as const)),
}, contest)

Command.run(command, { version: '1' }).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain)
