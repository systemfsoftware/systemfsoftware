import { compileProject, CompilerManifest } from '@systemfsoftware/cell-compiler'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Match, Schema } from 'effect'

const Feature = makeFeature({ it })
const projectPath = (relative: string): string => decodeURIComponent(new URL(relative, import.meta.url).pathname)

const compiled = (tsconfigPath: string) =>
  Effect.flatMap(compileProject({ tsconfigPath }), (result) =>
    Match.value(result).pipe(
      Match.tag('Compiled', (compiled) =>
        Effect.map(
          Schema.decodeEffect(CompilerManifest)(compiled.manifest),
          (manifest) => ({ result: compiled, manifest }),
        )),
      Match.tag('Failed', (failed) =>
        Effect.die(
          new Error(
            failed.diagnostics.map((diagnostic) =>
              `${diagnostic.filePath ?? '<project>'}:${diagnostic.start ?? 0}: ${diagnostic.message}`
            ).join('\n'),
          ),
        )),
      Match.exhaustive,
    ))

const urlPath = (url: URL): string => decodeURIComponent(url.pathname).replace(/^\//, '')
const emittedPath = (path: string): string => urlPath(new URL(path, 'file:///root/'))
const importedPath = (artifactPath: string, specifier: string): string =>
  urlPath(new URL(specifier, `file:///root/${artifactPath}`))

const danglingImports = (
  artifacts: ReadonlyArray<{ readonly path: string; readonly text: string }>,
): ReadonlyArray<string> => {
  const emitted = new Set(artifacts.map((artifact) => emittedPath(artifact.path)))
  return artifacts.flatMap((artifact) =>
    [...artifact.text.matchAll(/(?:from\s+|import\s*\(\s*|import\s*)["'](\.[^"']+)["']/g)]
      .map((match) => importedPath(artifact.path, match[1] ?? ''))
      .filter((path) => !emitted.has(path))
  )
}

Feature('The compiler frontend discovers real workflow roots and emits deterministic artifacts')
  .live('the compiler drives a native tsrs server and WebCrypto outside the controlled scheduler')
  .withScenarioLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'The unexported trace corpus compiles twice to the same ESM and manifest',
      Gherkin.Do.pipe(
        When('the trace source project is compiled first')(
          'first',
          () => compiled(projectPath('../../trace/trace-spec/tsconfig.app.json')),
        ),
        When('the trace source project is compiled second')(
          'second',
          () => compiled(projectPath('../../trace/trace-spec/tsconfig.app.json')),
        ),
        Then('every real workflow and its local import closure is emitted deterministically')((s, expect) => {
          const { result: first, manifest } = s.first
          const { result: second } = s.second
          return expect({
            names: manifest.markers.map((marker) => marker.name),
            anonymous: manifest.markers.filter((marker) => marker.name === 'anonymous'),
            workflowArtifacts: first.artifacts.map((artifact) => artifact.path).filter((path) =>
              path.endsWith('.workflow.js')
            ),
            danglingImports: danglingImports(first.artifacts),
            emptyArtifacts: first.artifacts.filter((artifact) => artifact.text.length === 0).length,
            second,
          }).toEqual({
            names: [
              'combineAnyRelations',
              'combineRelationVerdicts',
              'judgeEdgePlacement',
              'judgeTempoAnswer',
              'negateRelationVerdict',
              'settleRemoteRead',
            ],
            anonymous: [],
            workflowArtifacts: [
              'node_modules/.cache/tsc/app/src/combine-any-relations.workflow.js',
              'node_modules/.cache/tsc/app/src/combine-relation-verdicts.workflow.js',
              'node_modules/.cache/tsc/app/src/judge-edge-placement.workflow.js',
              'node_modules/.cache/tsc/app/src/judge-tempo-answer.workflow.js',
              'node_modules/.cache/tsc/app/src/negate-relation-verdict.workflow.js',
              'node_modules/.cache/tsc/app/src/settle-remote-read.workflow.js',
            ],
            danglingImports: [],
            emptyArtifacts: 0,
            second: first,
          })
        }),
      ),
    )

    scenario(
      'Differential workflows are discovered without package entrypoint exports',
      Gherkin.Do.pipe(
        When('the differential source project is compiled')(
          'run',
          () => compiled(projectPath('../../sim/differential-spec/tsconfig.app.json')),
        ),
        Then('both internal workflow roots are marked')((s, expect) =>
          expect({
            names: s.run.manifest.markers.map((marker) => marker.name),
            danglingImports: danglingImports(s.run.result.artifacts),
          }).toEqual({
            names: ['judgeDualExits', 'selectDisagreementAttempt'],
            danglingImports: [],
          })
        ),
      ),
    )

    scenario(
      'Aliased, relative, and unnormalized inputs preserve the complete emitted closure',
      Gherkin.Do.pipe(
        When('the two-root fixture is compiled')(
          'run',
          () => compiled(projectPath('./__fixtures__/two-roots/tsconfig.json')),
        ),
        When('the same fixture is compiled through an unnormalized absolute path')(
          'unnormalized',
          () =>
            compiled(
              projectPath('./__fixtures__/two-roots/tsconfig.json').replace('/two-roots/', '/two-roots/../two-roots/'),
            ),
        ),
        When('the same fixture is compiled through a relative path')(
          'relative',
          () => compiled('./tests/__fixtures__/two-roots/tsconfig.json'),
        ),
        Then('both markers and every emitted dependency have stable paths and identities')((s, expect) =>
          expect({
            inputCoverage: {
              config: s.run.manifest.inputs.some((input) => input.sourcePath === 'tsconfig.json'),
              declarations: s.run.manifest.inputs.some((input) => input.sourcePath.endsWith('.d.ts')),
              sources: s.run.manifest.inputs.some((input) => input.sourcePath === 'roots.ts'),
            },
            portableHash: s.run.manifest.inputHash === s.unnormalized.manifest.inputHash &&
              s.run.manifest.inputHash === s.relative.manifest.inputHash,
            emittedPaths: s.run.manifest.emittedPaths,
            markers: s.run.manifest.markers.map((marker) => ({
              name: marker.name,
              role: marker.role,
              symbol: marker.symbol,
              sourcePath: marker.sourcePath,
              emittedPath: marker.role === 'decision' ? marker.emittedPath : undefined,
              identity: marker.markerId.startsWith(`roots.ts#${marker.name}@`),
              validSpan: marker.sourceSpan.start < marker.sourceSpan.end,
            })),
            danglingImports: danglingImports(s.run.result.artifacts),
            rootUsesWorkflow: s.run.result.artifacts.some((artifact) =>
              artifact.path.endsWith('/roots.js') && artifact.text.includes('CellWorkflow.make')
            ),
            schemaIsEmitted: s.run.result.artifacts.some((artifact) =>
              artifact.path.endsWith('/schema.js') && artifact.text.includes('TwoRootsCommand')
            ),
            shellIsExcluded: s.run.result.artifacts.every((artifact) => !artifact.text.includes('cell.two.roots')),
          }).toEqual({
            inputCoverage: { config: true, declarations: true, sources: true },
            portableHash: true,
            emittedPaths: [
              '../../../node_modules/.cache/tsc/app/roots.js',
              '../../../node_modules/.cache/tsc/app/schema.js',
              '../../../node_modules/.cache/tsc/app/workflow-barrel.js',
            ],
            markers: [
              {
                name: 'first',
                role: 'decision',
                symbol: 'first',
                sourcePath: 'roots.ts',
                emittedPath: '../../../node_modules/.cache/tsc/app/roots.js',
                identity: true,
                validSpan: true,
              },
              {
                name: 'second',
                role: 'decision',
                symbol: 'second',
                sourcePath: 'roots.ts',
                emittedPath: '../../../node_modules/.cache/tsc/app/roots.js',
                identity: true,
                validSpan: true,
              },
              {
                name: 'shell',
                role: 'shell',
                symbol: 'shell',
                sourcePath: 'roots.ts',
                emittedPath: undefined,
                identity: true,
                validSpan: true,
              },
            ],
            danglingImports: [],
            rootUsesWorkflow: true,
            schemaIsEmitted: true,
            shellIsExcluded: true,
          })
        ),
      ),
    )

    scenario(
      'Default, wrapped, destructured, bracket, and variable-alias calls are decision roots',
      Gherkin.Do.pipe(
        When('the call-form fixture is compiled')(
          'run',
          () => compiled(projectPath('./__fixtures__/call-forms/tsconfig.json')),
        ),
        Then('every call form is emitted with a unique stable identity')((s, expect) =>
          expect({
            names: s.run.manifest.markers.map((marker) => marker.name),
            uniqueIdentities: new Set(s.run.manifest.markers.map((marker) => marker.markerId)).size,
            danglingImports: danglingImports(s.run.result.artifacts),
          }).toEqual({
            names: ['bound', 'bracket', 'default', 'destructured', 'satisfied', 'variableAlias'],
            uniqueIdentities: 6,
            danglingImports: [],
          })
        ),
      ),
    )

    scenario(
      'Same-named roots in different scopes receive distinct identities',
      Gherkin.Do.pipe(
        When('the project with two same-named local roots is compiled')(
          'run',
          () => compiled(projectPath('./__fixtures__/duplicate-roots/tsconfig.json')),
        ),
        Then('both roots are emitted without a duplicate rejection')((s, expect) =>
          expect({
            names: s.run.manifest.markers.map((marker) => marker.name),
            identities: s.run.manifest.markers.map((marker) => marker.markerId.startsWith('roots.ts#shared@')),
            uniqueIdentities: new Set(s.run.manifest.markers.map((marker) => marker.markerId)).size,
          }).toEqual({
            names: ['shared', 'shared'],
            identities: [true, true],
            uniqueIdentities: 2,
          })
        ),
      ),
    )

    scenario(
      'Config key order is stable while an effective option change changes the input hash',
      Gherkin.Do.pipe(
        When('the first key-order fixture is compiled')(
          'first',
          () => compiled(projectPath('./__fixtures__/ordering-a/tsconfig.json')),
        ),
        When('the reordered key fixture is compiled')(
          'second',
          () => compiled(projectPath('./__fixtures__/ordering-b/tsconfig.json')),
        ),
        When('the changed compiler-option fixture is compiled')(
          'changed',
          () => compiled(projectPath('./__fixtures__/ordering-c/tsconfig.json')),
        ),
        Then('only the effective input change affects the hash')((s, expect) =>
          expect({
            sameMarkers: s.first.manifest.markers,
            reorderedHash: s.first.manifest.inputHash === s.second.manifest.inputHash,
            changedHash: s.first.manifest.inputHash !== s.changed.manifest.inputHash,
          }).toEqual({
            sameMarkers: s.second.manifest.markers,
            reorderedHash: true,
            changedHash: true,
          })
        ),
      ),
    )

    scenario(
      'A decision, piped shell, and process share one source file without splitting or impure emission',
      Gherkin.Do.pipe(
        When('the one-file process fixture is compiled')(
          'run',
          () => compiled(projectPath('../../effect-process/tests/__fixtures__/one-file/tsconfig.json')),
        ),
        Then('all three marker roles survive while only the decision graph is emitted')((s, expect) =>
          expect({
            markers: s.run.manifest.markers.map((marker) => ({
              role: marker.role,
              name: marker.name,
              emittedPath: marker.role === 'decision' ? marker.emittedPath : undefined,
            })),
            processCode: s.run.result.artifacts.some((artifact) =>
              artifact.text.includes('one-file-process') || artifact.text.includes('createMachine')
            ),
            shellCode: s.run.result.artifacts.some((artifact) => artifact.text.includes('process.one-file')),
            decisionCode: s.run.result.artifacts.some((artifact) => artifact.text.includes('helper')),
            danglingImports: danglingImports(s.run.result.artifacts),
          }).toEqual({
            markers: [
              {
                role: 'decision',
                name: 'decision',
                emittedPath: '../../../node_modules/.cache/tsc/app/effect-process/tests/__fixtures__/one-file/roots.js',
              },
              { role: 'process', name: 'process', emittedPath: undefined },
              { role: 'shell', name: 'shell', emittedPath: undefined },
            ],
            processCode: false,
            shellCode: false,
            decisionCode: true,
            danglingImports: [],
          })
        ),
      ),
    )

    scenario(
      'A project without workflow roots returns an empty successful manifest',
      Gherkin.Do.pipe(
        When('the empty project is compiled')(
          'run',
          () => compiled(projectPath('./__fixtures__/empty/tsconfig.json')),
        ),
        Then('empty pure output has no artifacts or mutation markers')((s, expect) =>
          expect({
            sourcePaths: s.run.manifest.sourcePaths,
            emittedPaths: s.run.manifest.emittedPaths,
            markers: s.run.manifest.markers,
            sourceInputs: s.run.manifest.inputs.some((input) => input.sourcePath.endsWith('workflow-barrel.ts')),
          }).toEqual({
            sourcePaths: ['../two-roots/workflow-barrel.ts'],
            emittedPaths: [],
            markers: [],
            sourceInputs: true,
          })
        ),
      ),
    )
  })
