import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import {
  CONFORMANCE_PACKAGE,
  DIFFERENTIAL_PACKAGE,
  FOREIGN_RUNNERS,
  GHERKIN_PACKAGE,
  TRACE_SPEC_PACKAGE,
} from './path.config.js'
import { basenameOf, isTestFile } from './path.js'

/**
 * What a test exercises, read from what it imports. A file is in every lane its
 * content selects, whatever its name or location (`SF-GATE-4`).
 */
export type Lane = 'behaviour' | 'conformance' | 'differential' | 'trace'

export type Lanes = ReadonlySet<Lane>

/** An import declaration that brings in types only, so it selects no runtime module. */
export const isTypeOnly = (node: ESTree.ImportDeclaration): boolean =>
  node.importKind === 'type' || (node.specifiers.length > 0 && node.specifiers.every(
    (specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type',
  ))

const HARNESS_LANES: ReadonlyArray<readonly [string, Lane]> = [
  [GHERKIN_PACKAGE, 'behaviour'],
  [CONFORMANCE_PACKAGE, 'conformance'],
  [DIFFERENTIAL_PACKAGE, 'differential'],
  [TRACE_SPEC_PACKAGE, 'trace'],
]

const isPackageOrSubpath = (source: string, pkg: string): boolean => source === pkg || source.startsWith(`${pkg}/`)

/** The lane a harness import selects: the package itself or any subpath of it. */
export const harnessLaneOf = (source: string): Lane | undefined =>
  HARNESS_LANES.find(([pkg]) => isPackageOrSubpath(source, pkg))?.[1]

const derive = (program: ESTree.Program): Lanes => {
  const lanes = new Set<Lane>()
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || isTypeOnly(statement)) continue
    const lane = harnessLaneOf(statement.source.value)
    if (lane !== undefined) lanes.add(lane)
  }
  return lanes
}

const NO_LANES: Lanes = new Set()

const cache = new WeakMap<ESTree.Program, Lanes>()

/**
 * The lanes the linted test file is in, derived once per program and shared by
 * every rule. A file is in a lane when Vitest runs it as a test (the `.test.ts` /
 * `.spec.ts` ending); a fixture or helper a test imports is not a test.
 * Call it from a visitor: the AST is complete once traversal starts.
 */
export const lanesOf = (context: Context): Lanes => {
  if (!isTestFile(basenameOf(context.filename))) return NO_LANES
  const program = context.sourceCode.ast
  const cached = cache.get(program)
  if (cached !== undefined) return cached
  const lanes = derive(program)
  cache.set(program, lanes)
  return lanes
}

/**
 * What a package is, declared once in its own lint config's `settings`:
 * `vitest-runner` for the packages that are the test framework itself. Every rule reads the same
 * declaration, so two rules can never disagree about it, and no rule takes a
 * role option (oxlint refuses one as a configuration error). The rule cannot
 * see how a package is wired, so it takes the declaration at its word; a
 * package that declares a role without being what it names gets that role's
 * treatment all the same, and the declaration is reviewed where it is made, in
 * the config diff.
 */
export const SETTINGS_KEY = '@systemfsoftware/oxlint-plugin-test-discipline'

const Role = S.Literals(['vitest-runner'])

const PluginSettings = S.Struct({
  [SETTINGS_KEY]: S.optional(S.Struct({ role: S.optional(Role) })),
})

const declaresRole = (context: Context, role: typeof Role.Type): boolean =>
  Option.exists(
    S.decodeUnknownOption(PluginSettings)(context.settings),
    (settings) => settings[SETTINGS_KEY]?.role === role,
  )

/**
 * Whether the linted file's package declares itself the Vitest runner. Settings
 * that do not decode declare no role, so every raw Vitest import is then refused.
 */
export const isRunnerPackage = (context: Context): boolean => declaresRole(context, 'vitest-runner')

const importsARunner = (program: ESTree.Program): boolean =>
  program.body.some((statement) =>
    statement.type === 'ImportDeclaration' && !isTypeOnly(statement) &&
    Object.keys(FOREIGN_RUNNERS).some((runner) => isPackageOrSubpath(statement.source.value, runner))
  )

/**
 * The runner lane: a test in a package that declares the `vitest-runner` role
 * and imports a Vitest runner module (`vitest`, `@effect/vitest`, the fork, or a
 * subpath of one). Outside such a package the same imports select no lane.
 */
export const isInRunnerLane = (context: Context): boolean =>
  isRunnerPackage(context) && importsARunner(context.sourceCode.ast)
