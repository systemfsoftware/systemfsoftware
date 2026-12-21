import { realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defaultClientConditions, defaultServerConditions } from 'vite'
import { defineConfig as defineVitestConfig } from 'vitest/config'

import { exists, firstExisting, readJson } from './files.js'

/** @typedef {import('vitest/config').ViteUserConfig} ViteUserConfig */
/** @typedef {NonNullable<ViteUserConfig['test']>} TestConfig */
/** @typedef {NonNullable<TestConfig['projects']>} Projects */
/**
 * The tiers a test block declares. `unit` runs when its package changed against `origin/main`;
 * `ci-only` runs only in CI. `defineConfig` removes the key before Vitest sees the config.
 *
 * @typedef {'unit' | 'ci-only'} AgentScopeTier
 */
/**
 * What one config load reads from disk about its own package: the exemption table entry that decides
 * where the guard applies, the fork setup files (guard and property defaults) its projects take, and the name and workspace root the
 * fork's provided context carries.
 *
 * @typedef {{
 *   readonly exemption: { readonly projects: readonly string[] | '*', readonly registrar: string } | undefined,
 *   readonly forkSetupFiles: ReadonlyArray<string>,
 *   readonly name: string,
 *   readonly plugins: ReadonlyArray<import('vite').Plugin>,
 *   readonly root: string,
 * }} PackageFacts
 */

/**
 * @param {unknown} value
 * @param {string} key
 * @returns {string}
 */
const stringField = (value, key) => {
  const field = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  return typeof field === 'string' ? field : ''
}

// Workspace packages expose their source under this condition in `exports`, so a
// test resolves a sibling's `src/` instead of a `dist/` this run may not have built.
// Both pipelines need it: node-environment tests resolve through the SSR resolver,
// while browser tests use the client one. Vite replaces the default conditions when
// they are set, so the defaults are spread back in rather than dropped.
const sourceCondition = '@systemfsoftware/source'

// The fork's package. Its own tests load its guard from source, since it holds no dependency on itself.
const forkPackage = '@systemfsoftware/vitest'

/**
 * The table that takes a package's tests out from under the guard, together with the runner that registers
 * them: vitest's own `it` is what the guard refuses, so every test another runner registers must not load it.
 * `projects` is `'*'` when the whole package is exempt, otherwise the names of the exempt inline test projects.
 * A block that registers Storybook stories is exempt without an entry here (`registersStories`).
 *
 * @type {Readonly<Record<string, { readonly projects: readonly string[] | '*', readonly registrar: string }>>}
 */
const guardExemptions = {
  '@systemfsoftware/oxlint-plugin-cell-architecture': {
    projects: '*',
    registrar: "oxlint's RuleTester registers every case with vitest's it",
  },
  '@systemfsoftware/oxlint-plugin-dmmf-workflow': {
    projects: '*',
    registrar: "oxlint's RuleTester registers every case with vitest's it",
  },
  '@systemfsoftware/oxlint-plugin-effect-platform': {
    projects: '*',
    registrar: "oxlint's RuleTester registers every case with vitest's it",
  },
  '@systemfsoftware/oxlint-plugin-effect-schema': {
    projects: '*',
    registrar: "oxlint's RuleTester registers every case with vitest's it",
  },
  '@systemfsoftware/oxlint-plugin-test-discipline': {
    projects: '*',
    registrar: "oxlint's RuleTester registers every case with vitest's it",
  },
  '@systemfsoftware/storybook-gherkin': {
    projects: ['storybook'],
    registrar: "Storybook's vitest plugin registers every story",
  },
}

const storybookAddonVitestStoryPluginName = 'vite-plugin-storybook-test'

/**
 * @param {unknown} pluginOption
 * @returns {Promise<boolean>}
 */
const registersStories = async (pluginOption) => {
  const plugin = await pluginOption
  if (Array.isArray(plugin)) return (await Promise.all(plugin.map(registersStories))).some(Boolean)
  return stringField(plugin, 'name') === storybookAddonVitestStoryPluginName
}

/**
 * A setup file the fork exports (`./guard`, `./property-defaults`), as an absolute path. The fork is looked up only where pnpm
 * links a package's declared dependencies, `<package>/node_modules/<fork>`: Node resolution is not
 * used because pnpm's bin shims put the whole virtual store on `NODE_PATH`, so it finds the fork from
 * a package that never declared it. Vitest reads a setup-file specifier without the project's resolve
 * conditions, so the fork's `./guard` export is resolved here: its source entry when that file exists,
 * so an unbuilt fork still guards, otherwise its built entry. A package that has not declared the fork,
 * or whose fork has no guard on disk, fails config load instead of running unguarded. Resolving it
 * reads the file system, so the config a package exports is a promise.
 *
 * @param {string} cwd
 * @param {string} name
 * @param {string} subpath the fork export, `./guard` or `./property-defaults`
 * @returns {Promise<string>}
 */
const forkSetupFile = async (cwd, name, subpath) => {
  if (name === forkPackage) return join(cwd, 'src', `${subpath.slice(2)}.ts`)
  const refuse = (/** @type {string} */ what) =>
    new Error(
      `[@systemfsoftware/vitest-config] ${name} ${what}, so its tests would run without the KTD8 guard. ` +
        `Add "${forkPackage}" to devDependencies of ${join(cwd, 'package.json')} ` +
        `(as "workspace:^" inside the systemfsoftware monorepo, otherwise the flake tarball or a version range), ` +
        `or name the exempt test project in vitest-config's guard exemption table.`,
    )
  const forkDir = join(cwd, 'node_modules', forkPackage)
  const manifestPath = join(forkDir, 'package.json')
  if (!(await exists(manifestPath))) throw refuse(`has no "${forkPackage}" linked in its own node_modules`)
  const exportsField = Reflect.get(Object(await readJson(manifestPath)), 'exports')
  const entry = Reflect.get(Object(exportsField), subpath)
  const found = await firstExisting(
    [stringField(entry, sourceCondition), stringField(entry, 'default')]
      .filter((file) => file.length > 0)
      .map((file) => join(forkDir, file)),
  )
  if (found === undefined) throw refuse(`links a "${forkPackage}" whose "${subpath}" export has no file on disk`)
  return realpath(found)
}

/**
 * The fork's `./vite` plugin, which publishes the commit and config facts its runner reads in workers. It loads from
 * the fork's build, since Node cannot import its TypeScript source; before the fork is built, or from a fork
 * without the entry, the run goes without it and the runner falls back to what its workers' environment names.
 *
 * @param {string} cwd the package directory
 * @param {string} name the package's npm name
 * @returns {Promise<ReadonlyArray<import('vite').Plugin>>}
 */
const forkPlugins = async (cwd, name) => {
  const forkDir = name === forkPackage ? cwd : join(cwd, 'node_modules', forkPackage)
  const manifestPath = join(forkDir, 'package.json')
  if (!(await exists(manifestPath))) return []
  const entry = Reflect.get(Object(Reflect.get(Object(await readJson(manifestPath)), 'exports')), './vite')
  const file = stringField(entry, 'default')
  if (file.length === 0 || !(await exists(join(forkDir, file)))) return []
  const plugin = await import(pathToFileURL(await realpath(join(forkDir, file))).href)
  return [plugin.propertyRunFacts()]
}

// A package config is evaluated with the package directory as the working directory (`pnpm --filter <pkg>
// test`, and turbo's per-package task), so `<cwd>/package.json` is the package this config belongs to.
/**
 * The facts about the package this config belongs to, read from disk once.
 *
 * @param {string} cwd
 * @returns {Promise<PackageFacts>}
 */
const packageFacts = async (cwd) => {
  const name = stringField(await readJson(join(cwd, 'package.json')), 'name')
  const exemption = guardExemptions[name]
  const forkFiles = exemption?.projects === '*'
    ? []
    : [await forkSetupFile(cwd, name, './guard'), await forkSetupFile(cwd, name, './property-defaults')]
  const root = await workspaceRoot(cwd)
  const plugins = exemption?.projects === '*' ? [] : await forkPlugins(cwd, name)
  return { exemption, forkSetupFiles: forkFiles, name, plugins, root }
}

/**
 * The workspace root: the nearest ancestor of `cwd` that holds `pnpm-workspace.yaml`, or `cwd` when none does.
 *
 * @param {string} cwd
 * @returns {Promise<string>}
 */
const workspaceRoot = async (cwd) => {
  let dir = cwd
  while (!(await exists(join(dir, 'pnpm-workspace.yaml')))) {
    const parent = dirname(dir)
    if (parent === dir) return cwd
    dir = parent
  }
  return dir
}

/**
 * The facts a run's provided context carries for the fork: this package's npm name and the workspace root every
 * rendered path is relativized against. The runner reads them with Vitest's `inject`, so a rerun line names the
 * package without the fork ever reading a built-in.
 *
 * @param {PackageFacts} facts
 * @returns {Record<string, string>}
 */
const packageProvide = (facts) => {
  /** @type {Record<string, string>} */
  const provided = {}
  if (facts.name.length > 0) provided['@systemfsoftware/vitest:package'] = facts.name
  if (facts.root.length > 0) provided['@systemfsoftware/vitest:workspace-root'] = facts.root
  return provided
}

/**
 * A test block with the package's own provided values merged over whatever it already provides.
 *
 * @param {TestConfig | undefined} test
 * @param {PackageFacts} facts
 * @returns {TestConfig}
 */
const withProvide = (test, facts) => ({ ...test, provide: { ...test?.provide, ...packageProvide(facts) } })

/**
 * A test block with the package's guard setup files added on top of its own, each at most once.
 * `guard` true adds them; false leaves them out, which an exempt project — one whose tests another
 * runner registers — must not carry.
 *
 * @param {TestConfig | undefined} test
 * @param {boolean} guard
 * @param {PackageFacts} facts
 * @returns {TestConfig}
 */
const withSetupFiles = (test, guard, facts) => {
  const own = (test?.setupFiles === undefined ? [] : [test.setupFiles].flat())
    .filter((file) => guard || !facts.forkSetupFiles.includes(file))
  return {
    ...test,
    setupFiles: [...new Set([...own, ...(guard ? facts.forkSetupFiles : [])])],
  }
}

/**
 * The agent-scope global setup this package ships for a tier, as an absolute path beside this
 * module, so the config points at the copy the package loads.
 *
 * @param {AgentScopeTier} tier
 * @returns {string}
 */
const agentScopeSetupFile = (tier) =>
  join(
    dirname(fileURLToPath(import.meta.url)),
    tier === 'ci-only' ? 'agent-scope-ci-only-global-setup.js' : 'agent-scope-global-setup.js',
  )

/**
 * The tier a test block declares, `unit` by default. An unknown value is a config error, never a
 * run that guesses.
 *
 * @param {unknown} test
 * @param {string} name the package's npm name, for the error
 * @returns {AgentScopeTier}
 */
const tierOf = (test, name) => {
  const tier = stringField(test, 'tier')
  if (tier === '') return 'unit'
  if (tier === 'unit' || tier === 'ci-only') return tier
  throw new Error(
    `[@systemfsoftware/vitest-config] ${name} declares test.tier ${JSON.stringify(tier)}; ` +
      `use "unit" or "ci-only".`,
  )
}

/**
 * A test block without the `tier` key, which Vitest does not know.
 *
 * @param {TestConfig | undefined} test
 * @returns {TestConfig | undefined}
 */
const withoutTier = (test) => {
  if (test === undefined) return undefined
  /** @type {Record<string, unknown>} */
  const next = { ...test }
  Reflect.deleteProperty(next, 'tier')
  return /** @type {TestConfig} */ (next)
}

/**
 * A test block with the agent-scope global setup prepended to its own entries, so a config cannot
 * remove it. The setup refuses an agent's out-of-scope run before any test starts.
 *
 * @param {TestConfig | undefined} test
 * @param {AgentScopeTier} tier
 * @returns {TestConfig}
 */
const withAgentScope = (test, tier) => {
  const own = test?.globalSetup === undefined ? [] : [test.globalSetup].flat()
  return {
    ...withoutTier(test),
    globalSetup: [...new Set([agentScopeSetupFile(tier), ...own])],
  }
}

/**
 * Whether a project's tests are registered by a runner the guard does not apply to.
 *
 * @param {TestConfig | undefined} test
 * @param {PackageFacts} facts
 * @returns {boolean}
 */
const isExemptProject = (test, facts) => {
  const names = facts.exemption?.projects
  if (names === undefined || names === '*') return false
  const name = test?.name
  return typeof name === 'string' && names.includes(name)
}

/**
 * Whether a value is an inline project with a test block.
 *
 * @param {unknown} value
 * @returns {value is { readonly test?: TestConfig }}
 */
const isTestProject = (value) => typeof value === 'object' && value !== null && 'test' in value

/**
 * An inline project gets the setup files itself. A project the exemption table names, or one whose
 * stories Storybook registers (through its own plugins, or the root's when it has `extends: true`), is the
 * exception: the runner that registers its tests is not the fork's, so it takes the handoff without the guard.
 *
 * @param {unknown} project
 * @param {PackageFacts} facts
 * @param {boolean} rootRegistersStories
 * @returns {Promise<unknown>}
 */
const projectWithSetup = async (project, facts, rootRegistersStories) => {
  if (!isTestProject(project)) return project
  const test = project.test
  const registers = (rootRegistersStories && Reflect.get(project, 'extends') === true) ||
    (await registersStories(Reflect.get(project, 'plugins')))
  const guard = !isExemptProject(test, facts) && !registers
  return {
    ...project,
    test: withAgentScope(withProvide(withSetupFiles(test, guard, facts), facts), tierOf(test, facts.name)),
  }
}

/**
 * Vitest's `defineConfig` with the guard and the fork's provided context added to every block that runs
 * tests: the root when the config declares no projects, otherwise each inline project. The root of a
 * config with projects runs no tests of its own, and a project with `extends: true` inherits the root's
 * setup files, so a guard on that root would reach an exempt project. The config it builds is a promise,
 * because resolving the guard reads the file system.
 *
 * @param {ViteUserConfig} config
 * @returns {Promise<ViteUserConfig>}
 */
export const defineConfig = async (config) => {
  const facts = await packageFacts(process.cwd())
  const declared = config.test?.projects
  const rootTier = tierOf(config.test, facts.name)
  const rootRegistersStories = await registersStories(config.plugins)
  const base = withProvide(withSetupFiles(config.test, declared === undefined && !rootRegistersStories, facts), facts)
  if (declared === undefined) {
    return defineVitestConfig({
      ...config,
      plugins: [...(config.plugins ?? []), ...facts.plugins],
      test: withRunOutput(withAgentScope(base, rootTier)),
    })
  }
  return defineVitestConfig({
    ...config,
    plugins: [...(config.plugins ?? []), ...facts.plugins],
    test: {
      ...withRunOutput(withoutTier(base)),
      projects: /** @type {Projects} */ (await Promise.all(declared.map((project) =>
        projectWithSetup(project, facts, rootRegistersStories)
      ))),
    },
  })
}

// AGENT outranks CI. This repo's agent shell sets both, so a CI-first reading
// gives every agent run the thorough forge treatment - tenfold property draws
// and coverage - for work that wants fast feedback. An agent run is a dev run.
const isAgent = process.env['AGENT'] !== undefined

// Presence, not equality: GitHub Actions writes "true" and the agent shell
// writes "1", so testing against either value classifies the other as local.
// The same rule the fork's run-count table applies: any value except unset, empty, `false` and `0`.
const ciValue = process.env['CI']
export const isCI = !isAgent && ciValue !== undefined && !['', 'false', '0'].includes(ciValue)

/**
 * What an agent or CI run prints: the console output of a failing test only, and in CI the failures-only
 * `agent` reporter beside GitHub's annotations. A passing test's logs are noise to a reader that pays for
 * every line. An agent run also reruns only the tests whose loaded files changed since their last run
 * (`sinceLastRun`); a CI or local run still runs every test. Vitest reads these settings from the root
 * block, so they are set there once.
 *
 * @type {TestConfig}
 */
const runOutput = {
  ...(isAgent || isCI ? { silent: /** @type {const} */ ('passed-only') } : {}),
  ...(isAgent ? { sinceLastRun: true } : {}),
  ...(isCI ? { reporters: ['agent', 'github-actions'] } : {}),
}

/**
 * A root test block with the run's output settings under it: a `silent` or `reporters` the block sets
 * itself is kept.
 *
 * @param {TestConfig | undefined} test
 * @returns {TestConfig}
 */
const withRunOutput = (test) => ({ ...runOutput, ...test })

const sharedTestTimeout = isCI ? 30_000 : isAgent ? 15_000 : 8_000

/**
 * Spread into a `defineConfig` object that does not use `sharedConfig` as a whole.
 * Both pipelines need the condition, and Vite replaces its defaults when they are set.
 * @type {import('vitest/config').ViteUserConfig}
 */
export const sourceResolveConditions = {
  resolve: { conditions: [...defaultClientConditions, sourceCondition] },
  ssr: { resolve: { conditions: [...defaultServerConditions, sourceCondition] } },
}

/**
 * @type {import('vitest/config').ViteUserConfig}
 */
export const sharedConfig = {
  ...sourceResolveConditions,
  // Effect v3's `effect/TestClock` path, which models keep writing, resolves to
  // the fork's compat module; on its virtual time `adjust` lets that much time pass.
  resolve: {
    ...sourceResolveConditions.resolve,
    alias: { 'effect/TestClock': '@systemfsoftware/vitest/TestClock' },
  },
  test: {
    globals: false,
    environment: 'node',
    // The guard and the conformance handoff are added to every test block that runs tests by
    // `defineConfig`, which resolves the guard asynchronously; a config that spreads this object
    // still carries both.
    setupFiles: [],
    includeSource: ['src/**/*.{js,ts}'],
    exclude: ['**/.stryker-tmp/**', '**/node_modules/**', '**/.repo/**'],
    passWithNoTests: true,
    testTimeout: sharedTestTimeout,
    silent: false,
    ...runOutput,
    ...(isAgent ? { bail: 1 } : {}),
    coverage: {
      enabled: process.env['COVERAGE'] === 'true',
      provider: 'v8',
      reporter: ['json', 'html', 'lcov'],
    },
  },
}
