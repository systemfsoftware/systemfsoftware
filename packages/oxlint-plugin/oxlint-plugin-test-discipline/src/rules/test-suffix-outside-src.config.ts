import type { Lane } from './lane.js'
import { MESSAGE } from './path.config.js'

/**
 * A lane a test outside `src/` can be named for by a `.<word>.test.ts` suffix:
 * the property lane has no suffix requirement, and the runner lane exists only
 * in a package that declares the `vitest-runner` role.
 */
export type NamedLane = Exclude<Lane, 'property'> | 'runner'

/** The lane word each lane is named by: the dotted segment just before `.test.ts`. */
export const LANE_WORDS: Record<NamedLane, string> = {
  behaviour: 'integration',
  conformance: 'conformance',
  differential: 'differential',
  trace: 'trace',
  runner: 'runner',
}

/**
 * The lanes that take precedence over behaviour when a file is in several: its
 * name is a harness's. None outranks another, so a file importing several of
 * these harnesses may take the word of any one of them.
 */
export const SPECIFIC_LANES: ReadonlyArray<Extract<Lane, 'conformance' | 'differential' | 'trace'>> = [
  'conformance',
  'differential',
  'trace',
]

export const suffixOf = (lane: NamedLane): string => `.${LANE_WORDS[lane]}.test.ts`

export const LANE_MISMATCH_ACTUAL = 'a lane word that names no lane its imports select' as const
export const LANE_MISMATCH_FIX =
  'rename the file for a lane it imports: conformance-spec -> *.conformance.test.ts; differential-spec -> *.differential.test.ts; trace-spec -> *.trace.test.ts (a file importing several of these may take any of their words); effect-gherkin-spec alone -> *.integration.test.ts; a runner module alone, in a vitest-runner package -> *.runner.test.ts' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      "Outside src/, a test file whose imports select a harness or runner lane is named for that lane: the dotted segment before .test.ts is integration (the Gherkin harness), conformance, differential or trace, and when a file imports a harness besides the Gherkin one it takes that harness's word; a file importing several of the conformance, differential and trace harnesses may take any of their words. In a package whose lint settings declare the vitest-runner role, a test importing a Vitest runner module and no harness is in the runner lane and is named *.runner.test.ts. Every Gherkin Feature under `tests/` is an integration test, named `*.integration.test.ts`, whether or not its imports reach this repository's code. A file whose imports select no named lane (a plain unit test or a property test) has no suffix requirement.",
  },
  schema: [],
  messages: {
    laneMismatch: MESSAGE,
  },
} as const
