import { NodeHttpClient, NodeServices } from '@effect/platform-node'
import { asc, eq } from 'drizzle-orm'
import {
  Clock,
  Context,
  Deferred,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Queue,
  Schedule,
  Scope,
  Stream,
} from 'effect'
import { HttpBody, HttpClient } from 'effect/http'
import { ChildProcess } from 'effect/process'
import process from 'node:process'
import type { Records } from './audit.ts'
import { open, pathOf } from './database.ts'
import {
  behaviours,
  charges as chargesTable,
  refunds as refundsTable,
  requests as requestsTable,
} from './provider-tables.ts'
import { openForBusiness, Shop } from './shop.ts'

export type Build = 'readme' | 'careful'

/** What the provider does with an order's next request of a kind. */
export type Behaviour = Readonly<Pick<typeof behaviours.$inferSelect, 'kind' | 'how' | 'wait'>>

const make = (build: Build, folder: string) =>
  Effect.gen(function*() {
    const shop = yield* Shop
    const client = yield* HttpClient.HttpClient
    const scope = yield* Effect.scope
    const context = yield* Effect.context<NodeServices.NodeServices>()

    /** Starts a program of this folder in its own process and hands over the lines it prints. */
    const start = (program: string, env: Record<string, string>) =>
      Effect.gen(function*() {
        const child = yield* ChildProcess.make('node', [pathOf(program)], {
          env: { FOLDER: folder, ...env },
          extendEnv: true,
          stderr: 'inherit',
          killSignal: 'SIGKILL',
        })
        const lines = yield* Queue.unbounded<string>()
        yield* Effect.forkScoped(
          child.stdout.pipe(
            Stream.decodeText,
            Stream.splitLines,
            Stream.runForEach((line) => Queue.offer(lines, line)),
          ),
        )
        return { child, line: Queue.take(lines) }
      }).pipe(Effect.orDie, Effect.provideContext(context), Scope.provide(scope))

    const provider = yield* start('./provider.ts', {})
    const url = yield* provider.line
    const ledger = yield* open({ filename: `${folder}/provider.sqlite`, readonly: true })

    const requests = Effect.orDie(ledger.select().from(requestsTable).orderBy(asc(requestsTable.n)))
    const charges = Effect.orDie(ledger.select().from(chargesTable).where(eq(chargesTable.taken, true)))
    const refunds = Effect.orDie(ledger.select().from(refundsTable))

    /** Waits until something is so. Answers false when it still is not after the limit. */
    const until = (check: Effect.Effect<boolean>, limit: Duration.Input) =>
      check.pipe(
        Effect.repeat({ until: (so) => so, schedule: Schedule.spaced('10 millis') }),
        Effect.timeoutOption(limit),
        Effect.map(Option.isSome),
      )

    return {
      /** Starts a worker and waits until it takes orders. */
      startWorker: ({ halt = 'never', version }: { readonly version: number; readonly halt?: string }) =>
        Effect.gen(function*() {
          const { child, line } = yield* start('./worker.ts', {
            BUILD: build,
            HALT: halt,
            PROVIDER: url,
            VERSION: String(version),
          })
          yield* line
          const halted = yield* Deferred.make<void>()
          yield* Effect.forkIn(Effect.andThen(line, Deferred.succeed(halted, undefined)), scope)
          return {
            pid: Number(child.pid),
            /** Whether it reached the save it was told to halt at. */
            halted: Effect.map(Effect.timeoutOption(Deferred.await(halted), '20 seconds'), Option.isSome),
            kill: Effect.orDie(child.kill({ killSignal: 'SIGKILL' })),
            /** Asks it to stop, as a deploy does. */
            stop: Effect.orDie(child.kill({ killSignal: 'SIGTERM' })),
            /** Stops it where it stands, but never in the middle of a write, whose lock would stop everyone else too. */
            freeze: shop.betweenWrites(() => process.kill(Number(child.pid), 'SIGSTOP')),
            wake: Effect.sync(() => process.kill(Number(child.pid), 'SIGCONT')),
          }
        }),
      plan: (order: string, next: ReadonlyArray<Behaviour>) =>
        Effect.when(
          Effect.orDie(
            client.post(`${url}/plans`, {
              body: HttpBody.jsonUnsafe(next.map((behaviour) => ({ order, ...behaviour }))),
            }),
          ),
          Effect.succeed(next.length > 0),
        ),
      until,
      wait: (time: Duration.Input) => Effect.sleep(time),
      requests,
      charges,
      /** Orders whose charge or refund the provider has received and not answered. */
      inFlight: Effect.map(
        requests,
        (all) => all.filter(({ ended }) => !ended).map(({ order }) => order),
      ),
      /** Waits until every order has ended and nothing is on its way, or for two minutes, and then reads the records. */
      records: Effect.gen(function*() {
        yield* until(Effect.map(shop.waiting, (waiting) => waiting === 0), '2 minutes')
        yield* Effect.sleep('2 seconds')
        const runs = yield* shop.runs
        const records: Records = {
          orders: yield* shop.orders,
          charges: yield* charges,
          refunds: yield* refunds,
          tickets: yield* shop.tickets,
          cancellations: yield* shop.cancellations,
          told: yield* shop.told,
          refused: runs.filter(({ ended }) => ended === 'CheckpointRefused'),
          died: runs.filter(({ ended }) => ended === null),
        }
        return records
      }),
      /** Holds a seat for a new order until `hold` milliseconds from now. */
      place: ({ hold, id, seat }: { readonly id: string; readonly seat: number; readonly hold: number }) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) => shop.place(id, seat, now + hold)),
    }
  })

/** One sale: its shop, its payment provider, and the workers to start, freeze and kill. */
export class Stage extends Context.Service<Stage, Effect.Success<ReturnType<typeof make>>>()(
  '@systemfsoftware/effect-machine/examples/box-office/stage',
) {
  static readonly layer = (build: Build) =>
    Layer.unwrap(
      Effect.map(
        Effect.orDie(
          Effect.flatMap(FileSystem.FileSystem, (fs) => fs.makeTempDirectoryScoped({ prefix: 'box-office-' })).pipe(
            Effect.tap(openForBusiness),
          ),
        ),
        (folder) => Layer.provideMerge(Layer.effect(Stage, make(build, folder)), Shop.layer(folder)),
      ),
    ).pipe(Layer.provide([NodeServices.layer, NodeHttpClient.layerUndici]))
}
