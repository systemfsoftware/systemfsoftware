import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { compileProject } from '@systemfsoftware/cell-compiler'
import { Sandwich, Workflow } from '@systemfsoftware/effect-cell-types'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Match, pipe } from 'effect'

import type { canonicalOrigins } from './__fixtures__/dmmf-corpus/module-origin.roots.js'

const Feature = makeFeature({ it })
const tsconfigPath = decodeURIComponent(
  new URL(
    './__fixtures__/dmmf-corpus/module-origin.tsconfig.json',
    import.meta.url,
  ).pathname,
)
const compile = () => compileProject({ tsconfigPath })

function assertEmittedWorkflow(value: unknown): asserts value is typeof canonicalOrigins {
  if (typeof value !== 'function' || !(Workflow.WorkflowSchemasKey in value)) {
    throw new Error('The emitted workflow is not callable with its workflow schemas')
  }
}

const emittedFilePath = (directory: string, path: string): string =>
  `${directory}/${path.split('/').filter((segment) => segment !== '..' && segment !== '.').join('/')}`

const executeCompiled = (result: ReturnType<typeof compile> extends Effect.Effect<infer R, never, never> ? R : never) =>
  Match.value(result).pipe(
    Match.tag('Failed', (failed) => {
      throw new Error(failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
    }),
    Match.tag('Compiled', (compiled) =>
      Effect.gen(function*() {
        const fileSystem = yield* FileSystem.FileSystem
        const directory = yield* fileSystem.makeTempDirectory({
          directory: `${process.cwd()}/tests`,
          prefix: '.emitted-',
        })
        return yield* Effect.gen(function*() {
          yield* Effect.forEach(compiled.artifacts, (artifact) => {
            const filename = emittedFilePath(directory, artifact.path)
            const parent = filename.slice(0, filename.lastIndexOf('/'))
            return fileSystem.makeDirectory(parent, { recursive: true }).pipe(
              Effect.flatMap(() => fileSystem.writeFileString(filename, artifact.text)),
            )
          }, { discard: true })
          const marker = compiled.manifest.markers.find((candidate) => candidate.name === 'canonicalOrigins')
          if (marker?.role !== 'decision') throw new Error('The emitted decision has no artifact')
          const path = emittedFilePath(directory, marker.emittedPath)
          const workflow = yield* Effect.promise(() => import(new URL(path, 'file:').href)).pipe(
            Effect.map((imported: { readonly canonicalOrigins: typeof canonicalOrigins }) => imported.canonicalOrigins),
          )
          assertEmittedWorkflow(workflow)
          return yield* pipe(
            Sandwich.named('cell.emitted.execution'),
            Sandwich.read((value: string) => Effect.succeed({ _tag: 'TwoRootsCommand' as const, value })),
            Sandwich.decide(workflow, {
              FirstDecision: (decision) => Effect.succeed(decision.value),
              FirstDecisionError: (error) => Effect.succeed(error.message),
              CommandRejected: (rejected) => Effect.succeed(rejected.issue),
            }),
            Sandwich.write,
          ).run('expected')
        }).pipe(
          Effect.ensuring(Effect.orDie(fileSystem.remove(directory, { recursive: true, force: true }))),
        )
      })),
    Match.exhaustive,
  )

Feature('The compiler emits approved pure graphs and skips unchanged emission')
  .live('the real frontend emits Effect primitives without traversing package internals')
  .withScenarioLayer(NodeFileSystem.layer)
  .body(({ scenario }) => {
    scenario(
      'Canonical local origins and unchanged input hashes control emission',
      Gherkin.Do.pipe(
        When('the module-origin fixture is compiled')('first', compile),
        When('the unchanged fixture is compiled again')('second', compile),
        Then('Effect primitives emit and the cached result is reused')((s, expect) => {
          const first = Match.value(s.first).pipe(
            Match.tag('Compiled', (value) => value),
            Match.tag('Failed', (failed) => {
              throw new Error(failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
            }),
            Match.exhaustive,
          )
          const second = Match.value(s.second).pipe(
            Match.tag('Compiled', (value) => value),
            Match.tag('Failed', (failed) => {
              throw new Error(failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
            }),
            Match.exhaustive,
          )
          return expect({
            cached: second === first,
            identical: second.manifest === first.manifest && second.artifacts === first.artifacts,
            emitted: first.artifacts.length > 0 && first.manifest.emittedPaths.length > 0,
            reachable: first.manifest.markers[0]?.reachablePureSymbols.map((symbol) => symbol.symbol),
          }).toEqual({
            cached: true,
            identical: true,
            emitted: true,
            reachable: expect.arrayContaining([
              'canonicalOrigins',
              'viaArray',
              'viaOption',
              'viaMatch',
              'viaSchema',
              'Date',
              'fetch',
            ]),
          })
        }),
      ),
    )

    scenario(
      'The Effect host executes emitted ESM through the piped command shell',
      Gherkin.Do.pipe(
        When('the fixture is compiled and its emitted workflow runs')(
          'outcome',
          () => Effect.flatMap(compile(), executeCompiled),
        ),
        Then('every approved Effect primitive contributes to the literal domain decision')((s, expect) =>
          expect(s.outcome).toBe('expected:expected:expected:expected:1:expected:@ts-expect-error')
        ),
      ),
    )
  })
