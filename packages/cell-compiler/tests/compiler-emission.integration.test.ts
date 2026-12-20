import { compileProject } from '@systemfsoftware/cell-compiler'
import { Gherkin, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Layer, Match } from 'effect'

const Feature = makeFeature({ it })
const tsconfigPath = decodeURIComponent(
  new URL(
    './__fixtures__/dmmf-corpus/module-origin.tsconfig.json',
    import.meta.url,
  ).pathname,
)
const compile = () => compileProject({ tsconfigPath })

Feature('The compiler emits approved pure graphs and skips unchanged emission')
  .live('the real frontend emits Effect primitives without traversing package internals')
  .withScenarioLayer(Layer.empty)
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
  })
