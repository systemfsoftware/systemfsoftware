import { compileProject, CompilerManifest } from '@systemfsoftware/cell-compiler'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Schema } from 'effect'

const Feature = makeFeature({ it })
const projectPath = (relative: string): string => decodeURIComponent(new URL(relative, import.meta.url).pathname)

const compiled = (tsconfigPath: string) =>
  Effect.flatMap(
    compileProject({ tsconfigPath }),
    (result) =>
      Effect.map(Schema.decodeUnknownEffect(CompilerManifest)(result.manifest), (manifest) => ({ result, manifest })),
  )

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
        Then('every real workflow is marked and the second result is identical')((s, expect) => {
          const { result: first, manifest } = s.first
          const { result: second } = s.second
          return expect({
            diagnostics: first.diagnostics,
            names: manifest.markers.map((marker) => marker.name),
            artifacts: first.artifacts.map((artifact) => artifact.path),
            second,
          }).toEqual({
            diagnostics: [],
            names: [
              'combineAnyRelations',
              'combineRelationVerdicts',
              'judgeEdgePlacement',
              'judgeTempoAnswer',
              'negateRelationVerdict',
              'settleRemoteRead',
            ],
            artifacts: [
              'node_modules/.cache/tsc/app/src/combine-any-relations.workflow.js',
              'node_modules/.cache/tsc/app/src/combine-relation-verdicts.workflow.js',
              'node_modules/.cache/tsc/app/src/judge-edge-placement.workflow.js',
              'node_modules/.cache/tsc/app/src/judge-tempo-answer.workflow.js',
              'node_modules/.cache/tsc/app/src/negate-relation-verdict.workflow.js',
              'node_modules/.cache/tsc/app/src/settle-remote-read.workflow.js',
            ],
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
            diagnostics: s.run.result.diagnostics,
            names: s.run.manifest.markers.map((marker) => marker.name),
          }).toEqual({
            diagnostics: [],
            names: ['judgeDualExits', 'selectDisagreementAttempt'],
          })
        ),
      ),
    )

    scenario(
      'An aliased barrel import supports two decision roots in one source file',
      Gherkin.Do.pipe(
        When('the two-root fixture is compiled')(
          'run',
          () => compiled(projectPath('./__fixtures__/two-roots/tsconfig.json')),
        ),
        When('the same fixture is compiled through a non-normalized absolute path')(
          'aliased',
          () => compiled(projectPath('./__fixtures__/two-roots/../two-roots/tsconfig.json')),
        ),
        Then('both markers point to the same emitted source artifact')((s, expect) =>
          expect({
            diagnostics: s.run.result.diagnostics,
            inputCoverage: {
              config: s.run.manifest.inputs.some((input) => input.sourcePath === 'tsconfig.json'),
              declarations: s.run.manifest.inputs.some((input) => input.sourcePath.endsWith('.d.ts')),
            },
            portableHash: s.run.manifest.inputHash === s.aliased.manifest.inputHash,
            markers: s.run.manifest.markers.map((marker) => ({
              name: marker.name,
              role: marker.role,
              sourcePath: marker.sourcePath,
              emittedPath: marker.emittedPath,
            })),
          }).toEqual({
            diagnostics: [],
            inputCoverage: { config: true, declarations: true },
            portableHash: true,
            markers: [
              {
                name: 'first',
                role: 'decision',
                sourcePath: 'roots.ts',
                emittedPath: '../../../node_modules/.cache/tsc/app/roots.js',
              },
              {
                name: 'second',
                role: 'decision',
                sourcePath: 'roots.ts',
                emittedPath: '../../../node_modules/.cache/tsc/app/roots.js',
              },
            ],
          })
        ),
      ),
    )

    scenario(
      'An unnamed decision root produces a diagnostic instead of disappearing',
      Gherkin.Do.pipe(
        When('the project with an unnamed default export is compiled')(
          'run',
          () => compileProject({ tsconfigPath: projectPath('./__fixtures__/invalid-roots/tsconfig.json') }),
        ),
        Then('the invalid root is reported without a manifest')((s, expect) =>
          expect({
            diagnostics: s.run.diagnostics.map((diagnostic) => ({
              filePath: diagnostic.filePath,
              message: diagnostic.message,
            })),
            artifactCount: s.run.artifacts.length,
            hasManifest: s.run.manifest !== undefined,
          }).toEqual({
            diagnostics: [{
              filePath: 'roots.ts',
              message: 'Workflow.make decision root must be a named variable declaration',
            }],
            artifactCount: 0,
            hasManifest: false,
          })
        ),
      ),
    )

    scenario(
      'Same-named roots in different scopes cannot emit duplicate workflow identities',
      Gherkin.Do.pipe(
        When('the project with two same-named local roots is compiled')(
          'run',
          () => compileProject({ tsconfigPath: projectPath('./__fixtures__/duplicate-roots/tsconfig.json') }),
        ),
        Then('the duplicate identity is reported without a manifest')((s, expect) =>
          expect({
            diagnostics: s.run.diagnostics.map((diagnostic) => diagnostic.message),
            artifactCount: s.run.artifacts.length,
            hasManifest: s.run.manifest !== undefined,
          }).toEqual({
            diagnostics: ['Duplicate workflow identity roots.ts#shared'],
            artifactCount: 0,
            hasManifest: false,
          })
        ),
      ),
    )
  })
