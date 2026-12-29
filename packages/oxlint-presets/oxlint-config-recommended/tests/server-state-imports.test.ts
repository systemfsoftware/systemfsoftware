import { matchesGlob } from 'node:path'

import effectPlatform from '@systemfsoftware/oxlint-plugin-effect-platform'
import { expect, it } from 'vitest'

import { lintDiagnostics } from './__fixtures__/oxlint-diagnostics.js'

// R5 of compound-packs/ui-state/server-data-lives-in-atoms.md, written out from the pack rule, not read from the preset.
const SERVER_STATE = [
  '@tanstack/react-query',
  '@tanstack/react-query-devtools',
  '@tanstack/react-query-persist-client',
  '@tanstack/react-query-next-experimental',
  'react-query',
  'swr',
  'urql',
  '@apollo/client/react',
  '@reduxjs/toolkit/query/react',
  '@trpc/react-query',
  '@trpc/tanstack-react-query',
] as const

const PACK_RULE = 'ui-state/server-data-lives-in-atoms'

const NODE_DIRECT_RULE = '@systemfsoftware/oxlint-plugin-effect-platform/no-direct-node'
const NO_DIRECT_NODE = 'no-direct-node'

const SERVER_STATE_IMPORT = '@tanstack/react-query'
const CONSUMER_OWN = '@consumer/legacy-client'
const DRIFT_FILES = [
  'src/Page.tsx',
  'src/__fixtures__/both.ts',
  'fixtures/both.ts',
  'testResources/both.ts',
  'both.test.ts',
] as const

interface RestrictedImport {
  readonly specifier: string
  readonly severity: string
  readonly help: string
}

const restrictedImports = async (
  path: string,
  config = 'recommended.config.ts',
): Promise<readonly RestrictedImport[]> =>
  (await lintDiagnostics(config, path))
    .filter((diagnostic) => diagnostic.code === 'eslint(no-restricted-imports)')
    .map((diagnostic) => ({
      specifier: /^'(.+)' import/.exec(diagnostic.message)?.[1] ?? diagnostic.message,
      severity: diagnostic.severity,
      help: diagnostic.help ?? '',
    }))

const specifiers = async (path: string, config?: string): Promise<readonly string[]> =>
  (await restrictedImports(path, config)).map((report) => report.specifier).toSorted()

const nodeReach = async (path: string, config = 'recommended.config.ts') =>
  (await lintDiagnostics(config, path))
    .filter((diagnostic) => diagnostic.code.includes(`(${NO_DIRECT_NODE})`))
    .map(({ severity, message }) => ({ severity, message }))

const libraryOf = (specifier: string): string =>
  SERVER_STATE.find((name) => specifier.startsWith(`${name}/`)) ?? specifier

it('reports an import of every server-state library the pack rule names', async () => {
  expect(await specifiers('src/server-state/names.ts')).toEqual([...SERVER_STATE].toSorted())
}, 60_000)

it('reports an import of a subpath of every server-state library the pack rule names', async () => {
  const libraries = (await specifiers('src/server-state/subpaths.ts')).map(libraryOf)
  expect(libraries.toSorted()).toEqual([...SERVER_STATE].toSorted())
}, 60_000)

it('reports type-only imports, re-exports and dynamic import() of a server-state library', async () => {
  expect(await specifiers('src/server-state/forms.ts')).toEqual(['@tanstack/react-query', 'swr', 'urql'])
}, 60_000)

it('reports a local module that re-exports a server-state hook', async () => {
  expect(await specifiers('src/shell.ts')).toEqual(['@tanstack/react-query'])
}, 60_000)

it('leaves server-state cores that also serve non-React code alone', async () => {
  expect(await specifiers('src/server-state/allowed.ts')).toEqual([])
}, 60_000)

it('names the pack rule in every server-state report', async () => {
  const helps = (await restrictedImports('src/server-state/names.ts')).map((report) => report.help.includes(PACK_RULE))
  expect(helps).toEqual(SERVER_STATE.map(() => true))
}, 60_000)

it('reports the node builtin once through no-direct-node and the server-state import in a source file', async () => {
  expect(await specifiers('src/Page.tsx')).toEqual([SERVER_STATE_IMPORT])
  const node = await nodeReach('src/Page.tsx')
  expect(node).toHaveLength(1)
  expect(node[0]).toMatchObject({
    severity: 'error',
    message: expect.stringContaining("'node:fs'"),
  })
}, 60_000)

it('reports every server-state import and the node builtin as errors', async () => {
  const reports = await Promise.all(
    ['src/server-state/names.ts', 'src/Page.tsx'].map((path) => restrictedImports(path)),
  )
  expect(reports.flat().map((report) => report.severity)).toEqual(
    [...SERVER_STATE, SERVER_STATE_IMPORT].map(() => 'error'),
  )
  expect((await nodeReach('src/Page.tsx')).map((report) => report.severity)).toEqual(['error'])
}, 60_000)

it('reports only the server-state import in a fixtures directory and in a script outside src', async () => {
  expect(await Promise.all([specifiers('src/__fixtures__/both.ts'), specifiers('scripts/both.ts')])).toEqual([
    [SERVER_STATE_IMPORT],
    [SERVER_STATE_IMPORT],
  ])
  expect(await Promise.all([nodeReach('src/__fixtures__/both.ts'), nodeReach('scripts/both.ts')])).toEqual([[], []])
}, 60_000)

// The drift guard takes its file groups from effect-platform's own exported overrides, so a glob it adds or moves is
// linted here. Within a group the last override matching a file decides its no-direct-node value.
const nodeGroups = effectPlatform.configs.recommended.overrides.filter(
  (override) => override.rules?.[NODE_DIRECT_RULE] !== undefined,
)

const decidingNodeGroup = (file: string): number =>
  nodeGroups.findLastIndex((group) => group.files.some((glob) => matchesGlob(file, glob)))

const nodeGroupGlobs = nodeGroups.flatMap((group, index) =>
  group.files.map((glob) => ({
    glob,
    reportsNode: group.rules?.[NODE_DIRECT_RULE] !== 'off',
    file: DRIFT_FILES.find((file) => matchesGlob(file, glob) && decidingNodeGroup(file) === index),
  }))
)

const nodeDriftCases = nodeGroupGlobs.flatMap(({ glob, reportsNode, file }) =>
  file === undefined ? [] : [{ glob, file, reportsNode }]
)

it('has a drift fixture file for every glob effect-platform sets no-direct-node on', () => {
  expect(nodeGroupGlobs.filter(({ file }) => file === undefined).map(({ glob }) => glob)).toEqual([])
})

it.each(nodeDriftCases)(
  'keeps the no-direct-node verdict under the preset in effect-platform group $glob ($file)',
  async ({ file, reportsNode }) => {
    expect((await nodeReach(file)).map(({ severity }) => severity)).toEqual(reportsNode ? ['error'] : [])
  },
  60_000,
)

it.each(nodeDriftCases)(
  'keeps the no-direct-node verdict and the consumer pattern when a consumer spreads the exports, in group $glob ($file)',
  async ({ file, reportsNode }) => {
    expect(await specifiers(file, 'consumer-spread.config.ts')).toEqual(
      [SERVER_STATE_IMPORT, CONSUMER_OWN].toSorted(),
    )
    expect((await nodeReach(file, 'consumer-spread.config.ts')).map(({ severity }) => severity)).toEqual(
      reportsNode ? ['error'] : [],
    )
  },
  60_000,
)
