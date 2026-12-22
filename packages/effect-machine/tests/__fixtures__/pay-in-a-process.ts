import { NodeRuntime, NodeServices } from '@effect/platform-node'
import { RevisionConflict, Store, StoreUnavailable } from '@systemfsoftware/effect-machine'
import { Clock, Config, Console, Effect, FileSystem, Layer, Option } from 'effect'
import { Charge, Charged, payOrder } from '../../examples/pay-order.ts'

/** One file for each step. Creating a file fails when it exists, so only one process can save a step. */
const files = (folder: string) =>
  Layer.effect(
    Store,
    Effect.map(FileSystem.FileSystem, (fs) => ({
      load: (id: string) =>
        Effect.gen(function*() {
          const revision = (yield* fs.readDirectory(folder)).filter((name) => name.startsWith('step-')).length
          return revision === 0
            ? Option.none()
            : Option.some({ id, revision, body: yield* fs.readFileString(`${folder}/step-${revision}`) })
        }).pipe(Effect.mapError(({ message }) => StoreUnavailable.make({ id, reason: message }))),
      save: ({ id, body }: { readonly id: string; readonly body: string }, expected: number) =>
        Effect.mapError(
          fs.writeFileString(`${folder}/step-${expected + 1}`, body, { flag: 'wx' }),
          () => RevisionConflict.make({ id, expected }),
        ),
    })),
  )

/** Writes down the key it was given, then answers. */
const charge = (folder: string, answer: Effect.Effect<typeof Charged.Type>) =>
  Charge.writeLayer((_input, key) =>
    Effect.flatMap(FileSystem.FileSystem, (fs) => fs.writeFileString(`${folder}/charges`, `${key}\n`, { flag: 'a' }))
      .pipe(
        Effect.orDie,
        Effect.andThen(Console.log('charging')),
        Effect.andThen(answer),
      )
  )

NodeRuntime.runMain(
  Effect.gen(function*() {
    const folder = yield* Config.String('FOLDER')
    const hangs = yield* Config.Boolean('HANGS')
    const answer = hangs ? Effect.never : Effect.succeed(Charged.make({ receipt: 'r-1' }))
    const outcome = yield* Effect.provide(
      Effect.flatMap(Clock.currentTimeMillis, (now) => payOrder({ order: 'order-7', startedAt: now })),
      [files(folder), charge(folder, answer)],
    )
    yield* Console.log(outcome._tag)
  }).pipe(Effect.provide(NodeServices.layer)),
)
