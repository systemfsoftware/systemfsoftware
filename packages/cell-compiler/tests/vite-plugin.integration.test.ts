import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { compileProject, type CompileResult } from '@systemfsoftware/cell-compiler'
import { cellCompiler } from '@systemfsoftware/cell-compiler/vite'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Match } from 'effect'
import type { PlatformError } from 'effect/PlatformError'
import { build, createServer } from 'vite'
import { ViteTestError } from './__fixtures__/vite-plugin.fixture.js'

const Feature = makeFeature({ it })
const projectPath = (relative: string): string => decodeURIComponent(new URL(relative, import.meta.url).pathname)
const fixtureRoot = (name: string): string => projectPath(`./__fixtures__/${name}/`)
const tsconfigPath = (name: string): string => projectPath(`./__fixtures__/${name}/tsconfig.json`)

const summarize = (result: CompileResult) =>
  Match.value(result).pipe(
    Match.tag('Compiled', (compiled) => ({
      tag: compiled._tag,
      artifacts: compiled.artifacts,
      manifest: compiled.manifest,
    })),
    Match.tag('Failed', (failed) => ({ tag: failed._tag, diagnostics: failed.diagnostics })),
    Match.exhaustive,
  )

const seenResult = (seen: CompileResult | undefined): Effect.Effect<CompileResult, ViteTestError> =>
  seen === undefined
    ? Effect.fail(ViteTestError.make({ message: 'Vite produced no compiler result' }))
    : Effect.succeed(seen)

const viteFailure = <A>(message: string, cause: A): ViteTestError =>
  ViteTestError.make({
    message: cause instanceof Error ? `${message}: ${cause.message}` : message,
    cause,
  })

const viaBuild = (fixture: string): Effect.Effect<CompileResult, ViteTestError> =>
  Effect.suspend(() => {
    let seen: CompileResult | undefined
    return Effect.tryPromise({
      try: () =>
        build({
          root: fixtureRoot(fixture),
          configFile: false,
          logLevel: 'silent',
          plugins: [cellCompiler({
            tsconfigPath: tsconfigPath(fixture),
            onResult: (result) => {
              seen = result
            },
          })],
          build: { write: false, lib: { entry: fixtureRoot(fixture) + 'roots.ts', formats: ['es'] } },
        }),
      catch: (cause) => viteFailure('Vite build failed', cause),
    }).pipe(Effect.flatMap(() => seenResult(seen)))
  })

const viaDevelopment = (fixture: string): Effect.Effect<CompileResult, ViteTestError> =>
  Effect.suspend(() => {
    let seen: CompileResult | undefined
    return Effect.scoped(Effect.acquireRelease(
      Effect.tryPromise({
        try: () =>
          createServer({
            root: fixtureRoot(fixture),
            configFile: false,
            logLevel: 'silent',
            plugins: [cellCompiler({
              tsconfigPath: tsconfigPath(fixture),
              onResult: (result) => {
                seen = result
              },
            })],
          }),
        catch: (cause) => viteFailure('Vite development failed', cause),
      }),
      (server) => Effect.promise(() => server.close()),
    )).pipe(Effect.flatMap(() => seenResult(seen)))
  })

const viaWatch = (): Effect.Effect<
  {
    readonly initial: CompileResult
    readonly unrelated: CompileResult
    readonly changed: CompileResult
    readonly failed: CompileResult
    readonly recovered: CompileResult
    readonly barrelChanged: CompileResult
    readonly resultCount: number
  },
  ViteTestError,
  FileSystem.FileSystem
> =>
  Effect.gen(function*() {
    const fileSystem = yield* FileSystem.FileSystem
    const temporary = yield* fileSystem.makeTempDirectory({
      directory: projectPath('../'),
      prefix: '.cell-compiler-watch-',
    })
    const root = `${temporary}/watch-invalidation`
    const twoRoots = `${temporary}/two-roots`
    yield* fileSystem.makeDirectory(root, { recursive: true })
    yield* fileSystem.makeDirectory(twoRoots, { recursive: true })
    const copy = (source: string, target: string): Effect.Effect<void, PlatformError> =>
      Effect.flatMap(fileSystem.readFileString(source), (text) => fileSystem.writeFileString(target, text))
    for (const name of ['roots.ts', 'helper.ts', 'other.ts', 'late.ts']) {
      yield* copy(projectPath(`./__fixtures__/watch-invalidation/${name}`), `${root}/${name}`)
    }
    for (const name of ['schema.ts', 'workflow-barrel.ts']) {
      yield* copy(projectPath(`./__fixtures__/two-roots/${name}`), `${twoRoots}/${name}`)
    }
    const original = yield* fileSystem.readFileString(`${root}/helper.ts`)
    const config = yield* fileSystem.readFileString(projectPath('./__fixtures__/watch-invalidation/tsconfig.json'))
    yield* fileSystem.writeFileString(
      `${root}/tsconfig.json`,
      config.replace('../../../tsconfig.app.json', projectPath('../tsconfig.app.json')),
    )
    const pending: Array<(result: CompileResult) => void> = []
    let resultCount = 0
    const nextResult = (): Effect.Effect<CompileResult> => {
      const { promise, resolve } = Promise.withResolvers<CompileResult>()
      pending.push(resolve)
      return Effect.promise(() => promise)
    }
    const work = Effect.gen(function*() {
      const initialResult = nextResult()
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () =>
            createServer({
              root,
              configFile: false,
              logLevel: 'silent',
              server: { watch: { ignored: ['**/*'] } },
              plugins: [cellCompiler({
                tsconfigPath: `${root}/tsconfig.json`,
                onResult: (result) => {
                  resultCount += 1
                  pending.shift()?.(result)
                },
              })],
            }),
          catch: (cause) => viteFailure('Vite watch setup failed', cause),
        }),
        (server) => Effect.promise(() => server.close()),
      )
      const initial = yield* initialResult
      const unrelatedResult = nextResult()
      yield* Effect.sync(() => {
        server.watcher.emit('change', `${root}/other.ts`)
      })
      const unrelated = yield* unrelatedResult
      const changedResult = nextResult()
      yield* fileSystem.writeFileString(`${root}/helper.ts`, `${original}\n// reachable edit\n`)
      yield* Effect.sync(() => {
        server.watcher.emit('change', `${root}/helper.ts`)
      })
      const changed = yield* changedResult
      const failedResult = nextResult()
      yield* fileSystem.writeFileString(
        `${root}/helper.ts`,
        "import { late } from './late.js'\nexport const normalize = (value: string): string => late(value.trim())\n",
      )
      yield* fileSystem.writeFileString(
        `${root}/late.ts`,
        'export const late = (value: string): string => `${value}:${Date.now()}`\n',
      )
      yield* Effect.sync(() => {
        server.watcher.emit('change', `${root}/helper.ts`)
      })
      const failed = yield* failedResult
      const recoveredResult = nextResult()
      yield* fileSystem.writeFileString(`${root}/late.ts`, 'export const late = (value: string): string => value\n')
      yield* Effect.sync(() => {
        server.watcher.emit('change', `${root}/late.ts`)
      })
      const recovered = yield* recoveredResult
      const barrelResult = nextResult()
      const barrel = yield* fileSystem.readFileString(`${twoRoots}/workflow-barrel.ts`)
      yield* fileSystem.writeFileString(`${twoRoots}/workflow-barrel.ts`, `${barrel}\n// reachable barrel edit\n`)
      yield* Effect.sync(() => {
        server.watcher.emit('change', `${twoRoots}/workflow-barrel.ts`)
      })
      const barrelChanged = yield* barrelResult
      return { initial, unrelated, changed, failed, recovered, barrelChanged, resultCount }
    })
    return yield* work.pipe(
      Effect.scoped,
      Effect.ensuring(Effect.orDie(fileSystem.remove(temporary, { recursive: true, force: true }))),
    )
  }).pipe(Effect.mapError((cause) => viteFailure('Vite watch failed', cause)))

Feature('The Vite adapter delegates whole-project compilation to the public compiler')
  .live('Vite and the compiler run real local builds and development servers')
  .withScenarioLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'Direct, development, and production builds share accepted manifests',
      Gherkin.Do.pipe(
        When('the fixture is compiled directly')(
          'direct',
          () => compileProject({ tsconfigPath: tsconfigPath('two-roots') }),
        ),
        When('the fixture is compiled by Vite build')('built', () => viaBuild('two-roots')),
        When('the fixture is compiled by Vite development')('development', () => viaDevelopment('two-roots')),
        Then('all three entrypoints return the same manifest')((s, expect) =>
          expect({
            direct: summarize(s.direct),
            built: summarize(s.built),
            development: summarize(s.development),
          }).toEqual({
            direct: summarize(s.direct),
            built: summarize(s.direct),
            development: summarize(s.direct),
          })
        ),
      ),
    )

    scenario(
      'Direct, development, and production builds share rejection diagnostics',
      Gherkin.Do.pipe(
        When('the invalid fixture is compiled directly')(
          'direct',
          () => compileProject({ tsconfigPath: tsconfigPath('transitive-clock') }),
        ),
        When('the invalid fixture is compiled by Vite build')(
          'built',
          () => Effect.flip(viaBuild('transitive-clock')),
        ),
        When('the invalid fixture is compiled by Vite development')(
          'development',
          () => Effect.flip(viaDevelopment('transitive-clock')),
        ),
        Then('all three entrypoints return the same rejection')((s, expect) => {
          const direct = Match.value(s.direct).pipe(
            Match.tag('Failed', (failed) => failed),
            Match.tag('Compiled', () => {
              throw new Error('Expected direct compilation to fail')
            }),
            Match.exhaustive,
          )
          const message = direct.diagnostics[0].message
          return expect({
            tag: direct._tag,
            built: s.built.message.includes(message),
            development: s.development.message.includes(message),
          }).toEqual({ tag: 'Failed', built: true, development: true })
        }),
      ),
    )

    scenario(
      'Human and JSON diagnostics carry the same complete rejection',
      Gherkin.Do.pipe(
        When('the invalid fixture is compiled directly')(
          'direct',
          () => compileProject({ tsconfigPath: tsconfigPath('transitive-clock') }),
        ),
        When('Vite formats the same rejection')(
          'human',
          () => Effect.flip(viaBuild('transitive-clock')),
        ),
        Then('the human message contains every machine-readable diagnostic field')((s, expect) => {
          const failed = Match.value(s.direct).pipe(
            Match.tag('Failed', (value) => value),
            Match.tag('Compiled', () => {
              throw new Error('Expected direct compilation to fail')
            }),
            Match.exhaustive,
          )
          const diagnostic = failed.diagnostics[0]
          return expect({
            fullJsonMessage: s.human.message.includes(diagnostic.message),
            root: diagnostic.root !== undefined && diagnostic.message.includes(diagnostic.root),
            chain: diagnostic.chain !== undefined && diagnostic.message.includes(diagnostic.chain.join(' -> ')),
            rule: diagnostic.rule !== undefined && diagnostic.message.includes(diagnostic.rule),
            span: diagnostic.span !== undefined &&
              diagnostic.message.includes(`${diagnostic.span.start}-${diagnostic.span.end}`),
            replacement: diagnostic.replacement !== undefined && diagnostic.message.includes(diagnostic.replacement),
          }).toEqual({
            fullJsonMessage: true,
            root: true,
            chain: true,
            rule: true,
            span: true,
            replacement: true,
          })
        }),
      ),
    )

    scenario(
      'Watch events preserve unrelated output and invalidate reachable edits',
      Gherkin.Do.pipe(
        When('the watch fixture runs through development and file events')(
          'run',
          () => viaWatch().pipe(Effect.provide(NodeFileSystem.layer)),
        ),
        Then('unrelated, reachable, failed, recovered, and barrel edits share the compiler outcome')((s, expect) => {
          const compiled = (result: CompileResult, step: string) =>
            Match.value(result).pipe(
              Match.tag('Compiled', (value) => value),
              Match.tag('Failed', (failed) => {
                throw new Error(`${step}: ${failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n')}`)
              }),
              Match.exhaustive,
            )
          const initial = compiled(s.run.initial, 'initial')
          const unrelated = compiled(s.run.unrelated, 'unrelated')
          const changed = compiled(s.run.changed, 'changed')
          const recovered = compiled(s.run.recovered, 'recovered')
          const barrelChanged = compiled(s.run.barrelChanged, 'barrel')
          const failure = Match.value(s.run.failed).pipe(
            Match.tag('Failed', (failed) => ({
              failed: true,
              namesLateFile: failed.diagnostics.some((diagnostic) => diagnostic.filePath?.endsWith('late.ts') === true),
            })),
            Match.tag('Compiled', () => ({ failed: false, namesLateFile: false })),
            Match.exhaustive,
          )
          return expect({
            resultCount: s.run.resultCount,
            unrelatedPreserved: initial.manifest.inputHash === unrelated.manifest.inputHash,
            reachableChanged: initial.manifest.inputHash !== changed.manifest.inputHash,
            failed: failure.failed,
            failureNamesLateFile: failure.namesLateFile,
            recovered: recovered.manifest.inputHash !== changed.manifest.inputHash,
            barrelChanged: barrelChanged.manifest.inputHash !== recovered.manifest.inputHash,
          }).toEqual({
            resultCount: 6,
            unrelatedPreserved: true,
            reachableChanged: true,
            failed: true,
            failureNamesLateFile: true,
            recovered: true,
            barrelChanged: true,
          })
        }),
      ),
    )
  })
