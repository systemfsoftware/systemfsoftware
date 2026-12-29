import { checkPackage, type Finding, formatFinding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { EXPECTED_REFUSALS } from './decision-call-refusals.js'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))

const SUPPORT_FILES: readonly string[] = ['src/stock.workflow.ts']

const results = new Map<string, ReturnType<typeof checkPackage>>()
const checked = (name: string): ReturnType<typeof checkPackage> => {
  const cached = results.get(name)
  if (cached !== undefined) return cached
  const result = checkPackage({ rootDir: fixture(name) })
  results.set(name, result)
  return result
}

it('accepts the three allowed decision shapes, several outcomes with helpers, two decisions, test files and a property subject', () => {
  const result = checked('check-decision-accepted')
  expect(result.files).toBe(14)
  // No decision finding. These three files do hold unrelated exports.
  expect(result.findings.map((finding) => [finding.file, finding.rule, finding.found.split('other: ')[1]])).toEqual([
    ['src/cycle-left.ts', 'unrelated-exports', "(`* from './cycle-right.js'`), (`left`)"],
    ['src/cycle-right.ts', 'unrelated-exports', "(`* from './cycle-left.js'`), (`right`)"],
    ['src/type-query.ts', 'unrelated-exports', '(`PriceDecision`), (`SettleDecision`)'],
  ])
})

it('refuses every planted decision use with its file, call and fix', () => {
  const result = checked('check-decision-refused')
  expect(result.ok).toBe(false)
  expect(result.files).toBe(69)
  const byFile = new Map<string, readonly Finding[]>()
  for (const finding of result.findings) {
    const list = byFile.get(finding.file) ?? []
    byFile.set(finding.file, [...list, finding])
  }
  expect([...byFile.keys()].sort()).toEqual(Object.keys(EXPECTED_REFUSALS).sort())
  for (const [file, expected] of Object.entries(EXPECTED_REFUSALS)) {
    const rule = expected.rule ?? 'decision-call'
    const findings = byFile.get(file) ?? []
    const matching = findings.filter((finding) =>
      finding.rule === rule &&
      finding.found.includes(expected.found) &&
      finding.fix.includes(expected.fix ?? '')
    )
    expect(matching).toHaveLength(1)
    const finding = matching[0]
    if (finding === undefined) throw new Error(`no finding for ${file}`)
    const formatted = formatFinding(finding)
    expect(formatted).toMatch(
      new RegExp(`^${file.replaceAll('.', '\\.')}:\\d+:\\d+ \\[${rule}\\] found: .+\\. fix: .+\\.$`),
    )
  }
})

it('passes the refused package when only the first rule is considered', () => {
  const result = checked('check-decision-refused')
  expect(result.findings.some((finding) => finding.rule === 'one-boundary')).toBe(false)
})

it('reports no decision finding on support files holding a decision definition or unreadable re-export', () => {
  const result = checked('check-decision-refused')
  for (const file of SUPPORT_FILES) {
    expect(result.findings.filter((finding) => finding.file === file)).toEqual([])
  }
})
