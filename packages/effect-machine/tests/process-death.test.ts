import { NodeServices } from '@effect/platform-node'
import { describe, it } from '@systemfsoftware/vitest'
import { Effect, FileSystem, Stream } from 'effect'
import { ChildProcess } from 'effect/process'

const program = new URL('./__fixtures__/pay-in-a-process.ts', import.meta.url).pathname

const start = (folder: string, hangs: boolean) =>
  ChildProcess.make('node', [program], { env: { FOLDER: folder, HANGS: String(hangs) }, extendEnv: true })

describe('A process killed with SIGKILL during a write', () => {
  it('Should_RepeatTheWriteWithTheSameKey_When_SameIdRunsAgain', function*({ expect }) {
    const { afterDeath, charges, files, said } = yield* Effect.gen(function*() {
      const fs = yield* FileSystem.FileSystem
      const folder = yield* fs.makeTempDirectoryScoped()

      const first = yield* start(folder, true)
      yield* first.stdout.pipe(Stream.decodeText, Stream.splitLines, Stream.take(1), Stream.runDrain)
      yield* first.kill({ killSignal: 'SIGKILL' })
      const afterDeath = (yield* fs.readDirectory(folder)).toSorted()

      const second = yield* start(folder, false)
      const said = yield* second.stdout.pipe(Stream.decodeText, Stream.splitLines, Stream.runCollect)
      return {
        afterDeath,
        said,
        files: (yield* fs.readDirectory(folder)).toSorted(),
        charges: yield* fs.readFileString(`${folder}/charges`),
      }
    }).pipe(Effect.provide(NodeServices.layer))

    yield* expect({ afterDeath, said, files, charges }).toEqual({
      afterDeath: ['charges', 'step-1'],
      said: ['charging', 'Paid'],
      files: ['charges', 'step-1', 'step-2'],
      charges: 'pay/order-7/1/0\npay/order-7/1/0\n',
    })
  })
})
