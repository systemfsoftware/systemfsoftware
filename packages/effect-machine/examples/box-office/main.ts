import { NodeRuntime, NodeServices } from '@effect/platform-node'
import { Array as Arr, Clock, Config, Console, Effect, FileSystem, Random } from 'effect'
import process from 'node:process'
import { type Broken, broken, type Records, RULES, seatsSoldTwice, verdict } from './audit.ts'
import { fullSale } from './full-sale.ts'
import { MOMENTS, play } from './moments.ts'
import type { Build } from './stage.ts'

// Sells the same show twice, once as the README teaches and once with care, and prints what the audit found.
//   node packages/effect-machine/examples/box-office/main.ts
// `SEED` repeats a run's choices. The exit code is 1 when the careful build is BROKEN or a build is NOT TESTED.

const TITLES: Record<Build, string> = {
  readme: 'Built from the README',
  careful: 'Built with care, by someone who knows the traps',
}

/** What the careful build added, whether the package helped with it, and the rules it keeps. */
const EXTRAS = [
  {
    region: 'a cancellation is read again after a crash',
    keeps: ['cancelled'],
    help: 'worked around: a machine reads an event into memory and cannot confirm that it was saved',
  },
  {
    region: 'no ticket once a cancellation is recorded',
    keeps: ['cancelled'],
    help: 'outside the package: the check and the ticket share one database statement',
  },
  {
    region: 'an unanswered request is repeated with the same key',
    keeps: ['paidOnce', 'moneyBack'],
    help: 'worked around: asking again from `decide` gets a new key, so the repeat hides in the write layer',
  },
  {
    region: 'a charge in flight is kept running until its answer is known',
    keeps: ['moneyBack'],
    help: 'helped: a command returned again keeps running under its key',
  },
  {
    region: 'a charge that settles after the buyer is gone is refunded',
    keeps: ['moneyBack', 'told'],
    help: 'helped: `decide` must name the case, but nothing says the case exists',
  },
  {
    region: 'an order stays on the version that started it',
    keeps: ['ended', 'moneyBack'],
    help:
      'worked around: the package refuses a step from another version, so each order carries its own, and a release that changes the state must ship the old code too',
  },
] as const satisfies ReadonlyArray<
  { readonly region: string; readonly keeps: ReadonlyArray<keyof typeof RULES>; readonly help: string }
>

/** How many lines of code sit in a region of the careful build. */
const linesOf = (source: string, region: string): number => {
  const [, ...parts] = source.split(`// #region ${region}\n`)
  return parts.flatMap((part) => (part.split('// #endregion')[0] ?? '').split('\n'))
    .filter((line) => line.trim() !== '' && !/^\s*(?:\/\/|\/\*)/u.test(line)).length
}

interface Sale {
  readonly records: Records
  readonly steps: ReadonlyArray<{ readonly order: string; readonly revision: number }>
}

const story = ({ order }: Broken, { records, steps }: Sale): string => {
  const of = <Row extends { readonly order: string }>(rows: ReadonlyArray<Row>) =>
    rows.filter((row) => row.order === order)
  const total = (rows: ReadonlyArray<{ readonly amount: number }>) => rows.reduce((sum, { amount }) => sum + amount, 0)
  return [
    `${of(records.charges).length} charge(s), ${total(of(records.charges))} taken`,
    `${total(of(records.refunds))} refunded`,
    of(records.tickets).length > 0 ? 'has a ticket' : 'no ticket',
    of(records.cancellations).length > 0 ? 'cancellation accepted' : 'not cancelled',
    `told "${of(records.told)[0]?.outcome ?? 'nothing'}"`,
    `last saved step ${steps.find((step) => step.order === `sale/${order}`)?.revision ?? 'none'}`,
    ...(of(records.refused).length > 0 ? ['refused by the new version'] : []),
  ].join(', ')
}

const judge = (build: Build, seed: string) =>
  Effect.gen(function*() {
    const moments = yield* Effect.forEach(MOMENTS, (moment) => play({ build, moment }), { concurrency: 4 })
    const crowd = yield* fullSale(build).pipe(Random.withSeed(seed))
    const answer = verdict({
      records: [...moments.map(({ records }) => records), crowd.records],
      coverage: { ...crowd, moments },
    })

    yield* Console.log(`\n${TITLES[build]}: ${answer.answer}`)
    yield* Effect.forEach(moments, ({ name, reached, records }) => {
      const { answer: result } = verdict({
        records: [records],
        coverage: { orders: Infinity, faults: [], moments: [{ name, reached }] },
      })
      return Console.log(`  ${result.padEnd(10)}  ${name}`)
    })
    yield* Console.log(`  ${crowd.orders} more orders with random faults:`)
    yield* Effect.forEach(crowd.faults, ({ name, orders }) => Console.log(`    ${String(orders).padStart(4)}  ${name}`))
    if (answer.answer === 'NOT TESTED') yield* Effect.forEach(answer.missed, (missed) => Console.log(`  ${missed}`))
    // Each sale names its own orders, so a failure is told from the sale it happened in.
    const failures = [...moments, { ...crowd, name: 'the random orders' }].flatMap(({ name, records, steps }) =>
      broken(records).map((found) => ({ ...found, name, records, steps }))
    )
    yield* Effect.forEach(
      Object.values(Arr.groupBy(failures, ({ inReadme, rule }) => `${rule} ${String(inReadme)}`)),
      (group) => {
        const [first] = group
        return Console.log([
          `  Broken by ${group.length} order(s): ${RULES[first.rule]}`,
          `    ${first.inReadme ? 'The README says this can happen.' : 'The README does not warn of this.'}`,
          `    For one, in "${first.name}": ${story(first, first)}`,
        ].join('\n'))
      },
    )
    const twice = seatsSoldTwice(crowd.records)
    yield* Console.log(`  Seats sold twice (the package does not claim to prevent this): ${twice.length}`)
    return answer.answer
  })

NodeRuntime.runMain(
  Effect.gen(function*() {
    const seed = yield* Config.String('SEED').pipe(Config.withDefault(String(yield* Clock.currentTimeMillis)))
    yield* Console.log(`Seed ${seed}`)
    const readme = yield* judge('readme', seed)
    const careful = yield* judge('careful', seed)

    const fs = yield* FileSystem.FileSystem
    const sources = yield* Effect.forEach(
      ['./careful-sale.ts', './shop.ts'],
      (file) => fs.readFileString(new URL(file, import.meta.url).pathname),
    )
    yield* Console.log('\nWhat the careful build had to add:')
    yield* Effect.forEach(EXTRAS, ({ help, keeps, region }) =>
      Console.log(
        `  ${
          String(linesOf(sources.join('\n'), region)).padStart(3)
        } line(s)  ${region}\n               ${help}\n               keeps: ${
          keeps.map((rule) => RULES[rule]).join('; ')
        }`,
      ))
    process.exitCode = careful === 'HOLDS' && readme !== 'NOT TESTED' ? 0 : 1
  }).pipe(Effect.provide(NodeServices.layer)),
)
