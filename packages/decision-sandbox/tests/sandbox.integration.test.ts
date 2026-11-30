import { runSandbox, type SandboxOptions, type SandboxResult } from '@systemfsoftware/decision-sandbox'
import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer, Result } from 'effect'
import { SandboxRunRefused } from './__fixtures__/sandbox-run-refused.schema.js'

type Opaque<A = unknown> = A

const Feature = makeFeature({ it })

const fixture = (path: string): string => new URL(`./__fixtures__/${path}`, import.meta.url).pathname

const messageOf = (error: Opaque): string => error instanceof Error ? error.message : 'not an Error'

const runFixture = (entry: string, options?: Omit<SandboxOptions, 'entry'>) =>
  Effect.result(Effect.tryPromise({
    try: () => runSandbox({ entry, ...options }),
    catch: (error) => new SandboxRunRefused({ detail: messageOf(error) }),
  }))

const failureMessageOf = (outcome: Result.Result<SandboxResult, SandboxRunRefused>): string =>
  Result.match(outcome, { onSuccess: () => '', onFailure: (error) => error.detail })

const valueOf = (outcome: Result.Result<SandboxResult, SandboxRunRefused>): Opaque =>
  Result.match(outcome, { onSuccess: (result) => result.value, onFailure: () => 'the run failed' })

Feature('Refusing host capabilities in a sandbox')
  .live('a bundled fixture evaluated in a QuickJS context')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'A run that reads the clock is refused and names Date.now',
      Gherkin.Do.pipe(
        Given('the clock fixture entry')('entry', () => Effect.succeed(fixture('clock/clock.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the refusal names Date.now')((state, expect) =>
          expect(failureMessageOf(state.outcome)).toContain('Date.now')
        ),
      ),
    )

    scenario(
      'A run that draws randomness is refused and names Math.random',
      Gherkin.Do.pipe(
        Given('the random fixture entry')('entry', () => Effect.succeed(fixture('random/random.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the refusal names Math.random')((state, expect) =>
          expect(failureMessageOf(state.outcome)).toContain('Math.random')
        ),
      ),
    )

    scenario(
      'A run that calls file io is refused and names the host module',
      Gherkin.Do.pipe(
        Given('the filesystem fixture entry')('entry', () => Effect.succeed(fixture('filesystem/filesystem.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the refusal names node:fs')((state, expect) =>
          expect(failureMessageOf(state.outcome)).toContain('node:fs')
        ),
      ),
    )

    scenario(
      'A decision that imports a pure helper from an io module runs',
      Gherkin.Do.pipe(
        Given('the pure-helper fixture entry')('entry', () => Effect.succeed(fixture('pure-helper/entry.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the run returns the helper result')((state, expect) => expect(valueOf(state.outcome)).toEqual(42)),
      ),
    )

    scenario(
      'A run builds a date from a given value',
      Gherkin.Do.pipe(
        Given('the pure-date fixture entry')('entry', () => Effect.succeed(fixture('pure-date/pure-date.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the run returns the ISO text')((state, expect) =>
          expect(valueOf(state.outcome)).toEqual('1970-01-01T00:00:00.000Z')
        ),
      ),
    )

    scenario(
      'A run reaching process through the Function constructor is refused',
      Gherkin.Do.pipe(
        Given('the reflection fixture entry')('entry', () => Effect.succeed(fixture('reflection/reflection.ts'))),
        When('the sandbox runs it')('outcome', ({ entry }) => runFixture(entry)),
        Then('the refusal names process')((state, expect) =>
          expect(failureMessageOf(state.outcome)).toContain('process')
        ),
      ),
    )

    scenario(
      'An in-source block runs when its module is the live module',
      Gherkin.Do.pipe(
        Given('the in-source fixture entry')('entry', () => Effect.succeed(fixture('in-source/in-source.ts'))),
        When('the sandbox runs it as the live module')(
          'outcome',
          ({ entry }) => runFixture(entry, { liveModule: entry }),
        ),
        Then('the block ran and its value is returned')((state, expect) => expect(valueOf(state.outcome)).toEqual(42)),
      ),
    )

    scenario(
      'An in-source block is skipped when its module is not live',
      Gherkin.Do.pipe(
        Given('the in-source fixture entry')('entry', () => Effect.succeed(fixture('in-source/in-source.ts'))),
        When('the sandbox runs it with no live module')(
          'outcome',
          ({ entry }) => runFixture(entry),
        ),
        Then('the block was skipped')((state, expect) => expect(valueOf(state.outcome)).toEqual(0)),
      ),
    )

    scenario(
      'Two runs that share a counter module start fresh',
      Gherkin.Do.pipe(
        Given('two entries that share a counter module')(
          'entries',
          () => Effect.succeed([fixture('isolation/first.ts'), fixture('isolation/second.ts')]),
        ),
        When('the sandbox runs each entry in its own context')(
          'outcomes',
          ({ entries }) => Effect.forEach(entries, (entry) => runFixture(entry), { concurrency: 1 }),
        ),
        Then('each run sees the counter start at one')((state, expect) =>
          expect(state.outcomes.map(valueOf)).toEqual([1, 1])
        ),
      ),
    )

    scenario(
      'Only the module under test has a live in-source block',
      Gherkin.Do.pipe(
        Given('an entry that imports a module with its own block')('entries', () =>
          Effect.succeed({
            entry: fixture('live/a.ts'),
            imported: fixture('live/b.ts'),
          })),
        When('the sandbox runs the entry with itself as the live module')(
          'outcome',
          ({ entries }) => runFixture(entries.entry, { liveModule: entries.entry }),
        ),
        Then('the entry block ran and the imported block did not')((state, expect) =>
          expect(valueOf(state.outcome)).toEqual({ a: 1, b: 0 })
        ),
      ),
    )

    scenario(
      'An imported module is live when it is the run subject',
      Gherkin.Do.pipe(
        Given('an entry that imports a module with its own block')('entries', () =>
          Effect.succeed({
            entry: fixture('live/a.ts'),
            imported: fixture('live/b.ts'),
          })),
        When('the sandbox names the imported module as the live module')(
          'outcome',
          ({ entries }) => runFixture(entries.entry, { liveModule: entries.imported }),
        ),
        Then('only the imported block ran')((state, expect) => expect(valueOf(state.outcome)).toEqual({ a: 0, b: 1 })),
      ),
    )

    scenario(
      'An external test file has no live in-source block in its graph',
      Gherkin.Do.pipe(
        Given('an entry that imports a module with its own block')('entry', () => Effect.succeed(fixture('live/a.ts'))),
        When('the sandbox runs it with no live module')('outcome', ({ entry }) => runFixture(entry)),
        Then('neither block ran')((state, expect) => expect(valueOf(state.outcome)).toEqual({ a: 0, b: 0 })),
      ),
    )

    scenario(
      'A module specifier is replaced by an alias',
      Gherkin.Do.pipe(
        Given('the alias fixture entry and its runner')('entries', () =>
          Effect.succeed({
            entry: fixture('alias/entry.ts'),
            runner: fixture('alias/runner.ts'),
          })),
        When('the sandbox runs the entry with the runner aliased')(
          'outcome',
          ({ entries }) =>
            runFixture(entries.entry, { aliases: [{ module: 'sandbox-runner-module', path: entries.runner }] }),
        ),
        Then('the aliased module set the run global')((state, expect) =>
          expect(valueOf(state.outcome)).toEqual('aliased')
        ),
      ),
    )
  })
