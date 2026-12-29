import { expect, it } from 'vitest'

import { type Diagnostic, lintDiagnostics } from './__fixtures__/oxlint-diagnostics.js'

const FIXTURE = 'outside-src-fixture/'
const CONFIG = 'recommended.config.ts'

const reportsFor = async (path: string, ruleName: string): Promise<readonly Diagnostic[]> =>
  (await lintDiagnostics(CONFIG, `refusals/${path}`, FIXTURE))
    .filter((diagnostic) => diagnostic.code.includes(`(${ruleName})`))

it('refuses a direct fetch in a program outside src', async () => {
  const reports = await reportsFor('direct-fetch.ts', 'work-belongs-to-ports')
  expect(reports.map(({ severity, message }) => ({ severity, message }))).toContainEqual({
    severity: 'error',
    message: expect.stringContaining('fetch is forbidden'),
  })
}, 60_000)

it('refuses a cast and any in a program outside src', async () => {
  const diagnostics = await lintDiagnostics(CONFIG, 'refusals/cast.ts', FIXTURE)
  const rules = diagnostics.map(({ code, severity }) => `${code} ${severity}`).toSorted()
  expect(rules).toContain('typescript(consistent-type-assertions) error')
  expect(rules).toContain('typescript(no-explicit-any) error')
}, 60_000)

it('refuses Layer.Any and Layer.Layer<any> in a program outside src', async () => {
  const reports = await reportsFor('layer-any.ts', 'no-layer-any')
  expect(reports.map(({ severity, message }) => ({ severity, message: message.split(' is forbidden')[0] }))).toEqual([
    { severity: 'error', message: 'Layer.Any' },
    { severity: 'error', message: 'Layer.Layer<any>' },
  ])
}, 60_000)

it('refuses Layer.Any and Layer<any> through import types outside src', async () => {
  const reports = await reportsFor('import-layer-any.ts', 'no-layer-any')
  expect(reports.map(({ severity, message }) => ({ severity, message: message.split(' is forbidden')[0] }))).toEqual([
    { severity: 'error', message: 'Layer.Any' },
    { severity: 'error', message: 'Layer.Layer<any>' },
    { severity: 'error', message: 'Layer.Any' },
    { severity: 'error', message: 'Layer.Layer<any>' },
  ])
}, 60_000)

it('refuses a fetch helper reachable outside its layer in a program outside src', async () => {
  const reports = await reportsFor('helper-escape.ts', 'work-belongs-to-ports')
  expect(reports).toHaveLength(3)
  for (const report of reports) {
    expect(report).toMatchObject({ severity: 'error', message: expect.stringContaining('fetch is forbidden') })
  }
}, 60_000)

it('refuses a fetch reached through the node global object outside src', async () => {
  const reports = await reportsFor('global-fetch.ts', 'work-belongs-to-ports')
  expect(reports.map(({ severity, message }) => ({ severity, message }))).toContainEqual({
    severity: 'error',
    message: expect.stringContaining('fetch is forbidden'),
  })
}, 60_000)

it('refuses a fetch imported from a package outside src', async () => {
  const reports = await reportsFor('imported-fetch.ts', 'work-belongs-to-ports')
  expect(reports.map(({ severity, message }) => ({ severity, message }))).toContainEqual({
    severity: 'error',
    message: expect.stringContaining('fetch is forbidden'),
  })
}, 60_000)

it('refuses a machine built and never run in a program outside src', async () => {
  const reports = await reportsFor('machine-not-run.ts', 'machine-built-is-run')
  expect(reports.map(({ severity, message }) => ({ severity, message: message.split(' is forbidden')[0] }))).toEqual([
    { severity: 'error', message: 'a machine built by Machine.make' },
  ])
}, 60_000)

it('refuses a machine discarded with void in a program outside src', async () => {
  const reports = await reportsFor('machine-voided.ts', 'machine-built-is-run')
  expect(reports.map(({ severity, message }) => ({ severity, message: message.split(' is forbidden')[0] }))).toEqual([
    { severity: 'error', message: 'void machine' },
  ])
}, 60_000)

it('refuses a non-null assertion in a program outside src', async () => {
  const diagnostics = await lintDiagnostics(CONFIG, 'refusals/non-null.ts', FIXTURE)
  const rules = diagnostics.map(({ code, severity }) => `${code} ${severity}`).toSorted()
  expect(rules).toContain('typescript(no-non-null-assertion) error')
}, 60_000)

it('reports nothing for a legal program outside src, including as const', async () => {
  expect(await lintDiagnostics(CONFIG, 'refusals/legal.ts', FIXTURE)).toEqual([])
}, 60_000)
