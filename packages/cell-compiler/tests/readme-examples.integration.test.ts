import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, FileSystem, Match } from 'effect'
import { compileReadmeExample } from './__fixtures__/readme-compiler.js'

const Feature = makeFeature({ it })
const read = (path: URL) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(decodeURIComponent(path.pathname)))
const documentedSource = Effect.map(read(new URL('../README.md', import.meta.url)), (readme) => {
  const marker = '```ts compiler-readme\n'
  const start = readme.indexOf(marker) + marker.length
  return `${readme.slice(start, readme.indexOf('\n```', start))}\n`
})
const fixtureSource = read(new URL('./__fixtures__/readme-compiler.ts', import.meta.url))

Feature('The public compiler README example is compiled and executed')
  .live('the README example drives the native compiler')
  .withScenarioLayer(NodeFileSystem.layer)
  .body(({ scenario }) => {
    scenario(
      'The documented project compiler returns real emitted decisions',
      Gherkin.Do.pipe(
        When('the README example runs')('result', () => compileReadmeExample),
        When('the README and fixture sources are compared')(
          'sources',
          () => Effect.all([documentedSource, fixtureSource]),
        ),
        Then('the exact documented source emits the fixture decisions')((s, expect) => {
          const result = Match.value(s.result).pipe(
            Match.tag('Compiled', (compiled) => compiled),
            Match.tag('Failed', (failed) => {
              throw new Error(failed.diagnostics.map((diagnostic) => diagnostic.message).join('\n'))
            }),
            Match.exhaustive,
          )
          return expect({
            sameSource: s.sources[0] === s.sources[1],
            artifacts: result.artifacts.length > 0,
            decisions: result.manifest.markers.filter((marker) => marker.role === 'decision').length,
          }).toEqual({ sameSource: true, artifacts: true, decisions: 2 })
        }),
      ),
    )
  })
