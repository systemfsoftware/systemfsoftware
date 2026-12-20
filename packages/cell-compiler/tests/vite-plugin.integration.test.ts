import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { compileProject, type CompileResult } from '@systemfsoftware/cell-compiler'
import { cellCompiler } from '@systemfsoftware/cell-compiler/vite'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Layer, Match } from 'effect'
import { build, createServer } from 'vite'
import { ViteTestError } from './__fixtures__/vite-plugin.fixture.js'

const Feature = makeFeature({ it })
const projectPath = (relative: string): string => decodeURIComponent(new URL(relative, import.meta.url).pathname)
const fixtureRoot = (name: string): string => projectPath(`./__fixtures__/${name}/`)
const tsconfigPath = (name: string): string => projectPath(`./__fixtures__/${name}/tsconfig.json`)

const summarize = (result: CompileResult) =>
  Match.value(result).pipe(
    Match.tag('Compiled', (compiled) => ({
      tag: 'Compiled',
      hash: compiled.manifest.inputHash,
      markers: compiled.manifest.markers,
    })),
    Match.tag('Failed', (failed) => ({
      tag: 'Failed',
      diagnostics: failed.diagnostics.map((diagnostic) => ({
        root: diagnostic.root,
        rule: diagnostic.rule,
        chain: diagnostic.chain,
        span: diagnostic.span,
        replacement: diagnostic.replacement,
      })),
    })),
    Match.exhaustive,
  )

const seenResult = (seen: CompileResult | undefined): Effect.Effect<CompileResult, ViteTestError> =>
  seen === undefined
    ? Effect.fail(ViteTestError.make({ message: 'Vite produced no compiler result' }))
    : Effect.succeed(seen)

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
      catch: (cause) => ViteTestError.make({ message: 'Vite build failed', cause }),
    }).pipe(
      Effect.catch((error) => seen === undefined ? Effect.fail(error) : Effect.void),
      Effect.flatMap(() => seenResult(seen)),
    )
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
        catch: (cause) => ViteTestError.make({ message: 'Vite development failed', cause }),
      }),
      (server) => Effect.promise(() => server.close()),
    )).pipe(
      Effect.catch((error) => seen === undefined ? Effect.fail(error) : Effect.void),
      Effect.flatMap(() => seenResult(seen)),
    )
  })

const viaWatch = (): Effect.Effect<
  { readonly initial: CompileResult | undefined; readonly unrelated: CompileResult; readonly changed: CompileResult },
  ViteTestError,
  FileSystem.FileSystem
> =>
  Effect.gen(function*() {
    const fileSystem = yield* FileSystem.FileSystem
    const helperPath = projectPath('./__fixtures__/watch-invalidation/helper.ts')
    const otherPath = projectPath('./__fixtures__/watch-invalidation/other.ts')
    const original = yield* Effect.mapError(
      fileSystem.readFileString(helperPath),
      (cause) => ViteTestError.make({ message: 'Unable to read the watch fixture', cause }),
    )
    const pending: Array<(result: CompileResult) => void> = []
    const results: Array<CompileResult> = []
    const nextResult = (): Effect.Effect<CompileResult> =>
      Effect.callback<CompileResult>((resume) => {
        pending.push((result) => resume(Effect.succeed(result)))
      })
    const work = Effect.gen(function*() {
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () =>
            createServer({
              root: fixtureRoot('watch-invalidation'),
              configFile: false,
              logLevel: 'silent',
              server: { watch: { ignored: ['**/*'] } },
              plugins: [cellCompiler({
                tsconfigPath: tsconfigPath('watch-invalidation'),
                onResult: (result) => {
                  results.push(result)
                  pending.shift()?.(result)
                },
              })],
            }),
          catch: (cause) => ViteTestError.make({ message: 'Vite watch setup failed', cause }),
        }),
        (server) => Effect.promise(() => server.close()),
      )
      const unrelatedResult = nextResult()
      yield* Effect.sync(() => {
        server.watcher.emit('change', otherPath)
      })
      const unrelated = yield* unrelatedResult
      const changedResult = nextResult()
      yield* Effect.mapError(
        fileSystem.writeFileString(helperPath, `${original}\n// reachable edit\n`),
        (cause) => ViteTestError.make({ message: 'Unable to update the watch fixture', cause }),
      )
      yield* Effect.sync(() => {
        server.watcher.emit('change', helperPath)
      })
      const changed = yield* changedResult
      return { initial: results[0], unrelated, changed }
    })
    return yield* work.pipe(
      Effect.scoped,
      Effect.ensuring(Effect.orDie(Effect.mapError(
        fileSystem.writeFileString(helperPath, original),
        (cause) => ViteTestError.make({ message: 'Unable to update the watch fixture', cause }),
      ))),
    )
  })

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
        When('the invalid fixture is compiled by Vite build')('built', () => viaBuild('transitive-clock')),
        When('the invalid fixture is compiled by Vite development')(
          'development',
          () => viaDevelopment('transitive-clock'),
        ),
        Then('all three entrypoints return the same rejection')((s, expect) =>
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
      'Watch events preserve unchanged hashes and invalidate reachable edits',
      Gherkin.Do.pipe(
        When('the watch fixture runs through development and file events')(
          'run',
          () => viaWatch().pipe(Effect.provide(NodeFileSystem.layer)),
        ),
        Then('only the reachable edit changes the manifest input hash')((s, expect) => {
          const hash = (result: CompileResult | undefined): string =>
            result === undefined
              ? 'missing'
              : Match.value(result).pipe(
                Match.tag('Compiled', (compiled) => compiled.manifest.inputHash),
                Match.tag('Failed', () => 'failed'),
                Match.exhaustive,
              )
          return expect({
            unrelatedSame: hash(s.run.unrelated) === hash(s.run.initial),
            changedDifferent: hash(s.run.changed) !== hash(s.run.initial),
          }).toEqual({ unrelatedSame: true, changedDifferent: true })
        }),
      ),
    )
  })
