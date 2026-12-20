import { compileProject, type CompileResult } from '@systemfsoftware/cell-compiler'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Layer, Match } from 'effect'

const Feature = makeFeature({ it })
const projectPath = (relative: string): string => decodeURIComponent(new URL(relative, import.meta.url).pathname)
const compile = (relative: string) => compileProject({ tsconfigPath: projectPath(relative) })

const failedDiagnostics = (result: CompileResult) =>
  Match.value(result).pipe(
    Match.tag('Failed', (failed) =>
      failed.diagnostics.map((diagnostic) => ({
        root: diagnostic.root,
        chain: diagnostic.chain,
        rule: diagnostic.rule,
        filePath: diagnostic.filePath,
        replacement: diagnostic.replacement,
        hasSpan: diagnostic.span !== undefined,
        hasArtifacts: 'artifacts' in failed,
        hasManifest: 'manifest' in failed,
      }))),
    Match.tag('Compiled', () => {
      throw new Error('Expected compilation to fail')
    }),
    Match.exhaustive,
  )

Feature('The pure graph rejects impurity before emitting a workflow')
  .live('the compiler drives its native frontend and WebCrypto outside the controlled scheduler')
  .withScenarioLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'A clock reached through a helper and barrel carries the complete rejection chain',
      Gherkin.Do.pipe(
        When('the transitive-clock fixture is compiled')(
          'run',
          () => compile('./__fixtures__/transitive-clock/tsconfig.json'),
        ),
        Then('the clock is rejected with its root, chain, span, rule, and shell replacement')((s, expect) =>
          expect(failedDiagnostics(s.run)).toEqual([{
            root: 'settleRemoteRead',
            chain: ['settleRemoteRead', 'readClock', 'Date.now'],
            rule: 'ambient-clock',
            filePath: 'clock.ts',
            replacement: 'Move the clock into the Effect shell and pass its value into the decision.',
            hasSpan: true,
            hasArtifacts: false,
            hasManifest: false,
          }])
        ),
      ),
    )

    scenario(
      'Every dynamic or unchecked escape is rejected before emission',
      Gherkin.Do.pipe(
        When('the dynamic-escape fixture is compiled')(
          'run',
          () => compile('./__fixtures__/dynamic-escapes/tsconfig.json'),
        ),
        Then('each root reports its violated pure-IR rule')((s, expect) => {
          const actual = failedDiagnostics(s.run).map((diagnostic) => ({
            root: diagnostic.root,
            rule: diagnostic.rule,
            complete: (diagnostic.chain?.length ?? 0) > 0 && diagnostic.hasSpan &&
              (diagnostic.replacement?.length ?? 0) > 0 &&
              !diagnostic.hasArtifacts && !diagnostic.hasManifest,
          }))
          return expect(actual).toEqual([
            { root: 'randomness', rule: 'ambient-randomness', complete: true },
            { root: 'io', rule: 'io', complete: true },
            { root: 'mutation', rule: 'mutation', complete: true },
            { root: 'asynchronous', rule: 'async', complete: true },
            { root: 'assertion', rule: 'unchecked-assertion', complete: true },
            { root: 'suppression', rule: 'suppression', complete: true },
            { root: 'unresolved', rule: 'unresolved-symbol', complete: true },
            { root: 'dynamicImport', rule: 'dynamic-import', complete: true },
            { root: 'dynamicEval', rule: 'dynamic-code', complete: true },
            { root: 'dynamicFunction', rule: 'dynamic-code', complete: true },
            { root: 'reflectiveConstruct', rule: 'reflective-construction', complete: true },
            { root: 'constructorTraversal', rule: 'reflective-construction', complete: true },
            { root: 'nonLocalConstruction', rule: 'dynamic-construction', complete: true },
            { root: 'aliasedRandomness', rule: 'ambient-randomness', complete: true },
            { root: 'aliasedClock', rule: 'ambient-clock', complete: true },
            { root: 'singleConstructor', rule: 'reflective-construction', complete: true },
            { root: 'computedConstructor', rule: 'reflective-construction', complete: true },
            { root: 'computedRandomness', rule: 'ambient-randomness', complete: true },
            { root: 'computedMutation', rule: 'mutation', complete: true },
            { root: 'objectAssign', rule: 'mutation', complete: true },
            { root: 'spacedRandomness', rule: 'ambient-randomness', complete: true },
            { root: 'nonNull', rule: 'unchecked-assertion', complete: true },
            { root: 'loop', rule: 'unsupported-syntax', complete: true },
            { root: 'lookalike', rule: 'unapproved-import', complete: true },
            { root: 'schemaMethod', rule: 'ambient-clock', complete: true },
          ])
        }),
      ),
    )

    scenario(
      'The adapted suffix and unapproved-import corpus fails for semantic reasons',
      Gherkin.Do.pipe(
        When('the old-rule corpus is compiled')('run', () => compile('./__fixtures__/dmmf-corpus/tsconfig.json')),
        Then('suffix-free location is irrelevant and the Node import is denied')((s, expect) => {
          const actual = failedDiagnostics(s.run).map((diagnostic) => ({
            root: diagnostic.root,
            rule: diagnostic.rule,
            filePath: diagnostic.filePath,
            complete: (diagnostic.chain?.length ?? 0) > 0 && diagnostic.hasSpan &&
              (diagnostic.replacement?.length ?? 0) > 0 &&
              !diagnostic.hasArtifacts && !diagnostic.hasManifest,
          }))
          return expect(actual).toEqual([
            { root: 'externalRead', rule: 'unapproved-import', filePath: 'io.ts', complete: true },
            { root: 'suffixFree', rule: 'ambient-clock', filePath: 'helper.ts', complete: true },
          ])
        }),
      ),
    )

    scenario(
      'Local schema construction and canonical local globals remain pure',
      Gherkin.Do.pipe(
        When('the pure-construction fixture is compiled')(
          'run',
          () => compile('./__fixtures__/pure-construction/tsconfig.json'),
        ),
        Then('only the reached decision graph is recorded')((s, expect) => {
          const compiled = Match.value(s.run).pipe(
            Match.tag('Compiled', (result) => result),
            Match.tag('Failed', (failed) => {
              throw new Error(failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
            }),
            Match.exhaustive,
          )
          return expect(compiled.manifest.markers.map((marker) => ({
            name: marker.name,
            schemas: marker.schemaReferences.map((symbol) => symbol.symbol).sort(),
            reachable: marker.reachablePureSymbols.map((symbol) => symbol.symbol).sort(),
            provenance: marker.reachablePureSymbols.every((symbol) =>
              symbol.sourcePath.length > 0 && symbol.emittedPath.length > 0 &&
              symbol.sourceSpan.end >= symbol.sourceSpan.start
            ),
          }))).toEqual([{
            name: 'constructed',
            schemas: ['FirstDecision', 'FirstDecisionError', 'TwoRootsCommand'],
            reachable: ['Date', 'FirstDecision', 'constructed', 'now', 'staticBrand'],
            provenance: true,
          }])
        }),
      ),
    )
  })
