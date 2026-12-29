import { checkPackage, formatFinding } from '@systemfsoftware/module-check'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))

const configFixture = (name: string): string => fileURLToPath(new URL(`./fixtures/configs/${name}`, import.meta.url))

const results = new Map<string, ReturnType<typeof checkPackage>>()
const checked = (rootDir: string): ReturnType<typeof checkPackage> => {
  const cached = results.get(rootDir)
  if (cached !== undefined) return cached
  const result = checkPackage({ rootDir })
  results.set(rootDir, result)
  return result
}

interface ExpectedFinding {
  readonly rule: string
  readonly found: readonly string[]
  readonly count?: number
}

const EXPECTED_REFUSALS: Readonly<Record<string, ExpectedFinding>> = {
  'src/computed-namespace.ts': {
    rule: 'opaque-hop',
    found: ['computed member access on @systemfsoftware/effect-machine'],
    count: 2,
  },
  'src/conditioned-layer.ts': {
    rule: 'one-boundary',
    found: ['layer `paymentsLayer`', 'service `Audit`'],
  },
  'src/cross-package-decision.ts': {
    rule: 'one-boundary',
    found: ['decision `checkStock`', 'table `stockRows`'],
  },
  'src/decision-and-durable.ts': {
    rule: 'one-boundary',
    found: ['decision `settleOrder`', 'machine `eraseOrder`'],
  },
  'src/decision-and-machine.ts': {
    rule: 'one-boundary',
    found: ['decision `settleOrder`', 'machine `orderMachine`'],
  },
  'src/decision-and-table.ts': {
    rule: 'one-boundary',
    found: ['decision `checkStock`', 'table `stockRows`'],
  },
  'src/imported-layer.ts': {
    rule: 'one-boundary',
    found: ['layer `paymentsLayer`', 'service `Audit`'],
  },
  'src/namespace-constructors.ts': {
    rule: 'one-boundary',
    found: ['decision `checkStock`', 'table `stockRows`'],
  },
  'src/reexported-constructor.ts': {
    rule: 'one-boundary',
    found: ['decision `checkStock`', 'decision `reserveStock`'],
  },
  'src/service-static-layer.ts': {
    rule: 'one-boundary',
    found: ['service `Ledger`', 'layer `Ledger.layer`'],
  },
  'src/service-with-layer.ts': {
    rule: 'one-boundary',
    found: ['service `Inventory`', 'layer `layer`'],
  },
  'src/two-layers.ts': {
    rule: 'one-boundary',
    found: ['layer `layer`', 'layer `layerConfig`'],
  },
  'src/two-services.ts': {
    rule: 'one-boundary',
    found: ['service `Stock`', 'service `Prices`'],
  },
  'src/two-tables.ts': {
    rule: 'one-boundary',
    found: ['table `orders`', 'table `orderLines`'],
  },
  'src/object-decisions.ts': { rule: 'one-boundary', found: ['decision `a.x`', 'decision `b.x`'] },
  'src/wrapped-decisions.ts': { rule: 'one-boundary', found: ['decision `a`', 'decision `b`'] },
  'src/array-decisions.ts': { rule: 'one-boundary', found: ['decision `[a, b][0]`', 'decision `[a, b][1]`'] },
  'src/destructured-decisions.ts': { rule: 'one-boundary', found: ['decision `{ a, b }.a`', 'decision `{ a, b }.b`'] },
  // The second constructor is named inside a decorator argument, which scope analysis has to enter.
  'src/decorator-decisions.ts': { rule: 'one-boundary', found: ['2 boundaries', 'decision `accept`'] },
  'src/conditional-decisions.ts': { rule: 'one-boundary', found: ['2 boundaries', 'decision `pick`'] },
  'src/default-decision.ts': { rule: 'one-boundary', found: ['decision `named`', 'decision `default`'] },
  'src/static-decisions.ts': { rule: 'one-boundary', found: ['decision `Rules.accept`', 'decision `Rules.refuse`'] },
  'src/service-expression-and-layer.ts': {
    rule: 'one-boundary',
    found: ['service `parts.Clock`', 'layer `parts.payments`'],
  },
  'src/helper-decision-and-table.ts': { rule: 'one-boundary', found: ['decision `build`', 'table `rows`'] },
  'src/local-alias-decision.ts': { rule: 'one-boundary', found: ['decision `build`', 'table `rows`'] },
  'src/piped-layers.ts': { rule: 'one-boundary', found: ['layer `layer`', 'layer `layerConfig`'] },
  'src/function-piped-layers.ts': { rule: 'one-boundary', found: ['layer `layer`', 'layer `layerConfig`'] },
  'src/partial-service.ts': { rule: 'one-boundary', found: ['service `Stock`', 'service `Prices`'] },
  'src/created-tables.ts': { rule: 'one-boundary', found: ['table `orders`', 'table `lines`'] },
  'src/schema-tables.ts': { rule: 'one-boundary', found: ['table `orders`', 'table `lines`'] },
  'src/subpath-import-layer.ts': { rule: 'one-boundary', found: ['layer `paymentsLayer`', 'service `Audit`'] },
  'src/declared-reexport.ts': { rule: 'one-boundary', found: ['decision `checkStock`', 'table `stockRows`'] },
  'src/unreadable-decision.ts': {
    rule: 'opaque-hop',
    found: ['hop from ./missing-barrel.js'],
    count: 2,
  },
  'src/unreadable-layer.ts': {
    rule: 'opaque-hop',
    found: ['hop from ./missing-barrel.js'],
    count: 2,
  },
}

const listFiles = (directory: string): string[] => {
  const files: string[] = []
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) visit(path)
      else files.push(path)
    }
  }
  visit(directory)
  return files
}

const snapshotOf = (directory: string): string =>
  JSON.stringify(
    listFiles(directory)
      .sort()
      .map((path) => {
        const stats = statSync(path)
        return [relative(directory, path), stats.size, stats.mtimeMs]
      }),
  )

it('accepts the positive controls, among them a decision and a layer built from many calls', () => {
  const result = checked(fixture('check-accepted'))
  expect(result).toEqual({ ok: true, files: 15, findings: [] })
})

it('reports only files of the checked package when another workspace package violates the rule', () => {
  const accepted = checked(fixture('check-accepted'))
  expect(accepted.ok).toBe(true)
  expect(accepted.findings).toEqual([])

  const catalog = checked(fixture('catalog'))
  expect(catalog.files).toBe(4)
  expect(catalog.findings.map((finding) => finding.file)).toEqual(['src/mixed.ts'])
  expect(catalog.findings[0]?.rule).toBe('one-boundary')
})

it.each(Object.entries(EXPECTED_REFUSALS))(
  'refuses %s with the file, what it found and the split',
  (file, expected) => {
    const result = checked(fixture('check-refused'))
    expect(result.ok).toBe(false)
    expect(result.files).toBe(37)
    const forFile = result.findings.filter((finding) => finding.file === file && finding.rule === expected.rule)
    expect(forFile).toHaveLength(expected.count ?? 1)
    const finding = forFile[0]
    if (finding === undefined) throw new Error(`no finding for ${file}`)
    expect(finding.rule).toBe(expected.rule)
    expect(finding.file).toBe(file)
    expect(finding.line).toBeGreaterThanOrEqual(1)
    expect(finding.column).toBeGreaterThanOrEqual(1)
    for (const part of expected.found) expect(finding.found).toContain(part)
    expect(finding.fix.trim().length).toBeGreaterThan(0)
    expect(formatFinding(finding)).toMatch(
      new RegExp(`^${file.replaceAll('.', '\\.')}:\\d+:\\d+ \\[${expected.rule}\\] found: .+\\. fix: .+\\.$`),
    )
  },
)

it('accepts files holding only re-exports', () => {
  const result = checked(fixture('check-refused'))
  expect(result.findings.filter((finding) => finding.file === 'src/reexport-machine.ts')).toEqual([])
  expect(result.findings.filter((finding) => finding.file === 'src/catalog-barrel.ts')).toEqual([])
})

it('writes no file during a check', () => {
  const accepted = fixture('check-accepted')
  const refused = fixture('check-refused')
  const before = snapshotOf(fixture(''))
  checkPackage({ rootDir: accepted })
  checkPackage({ rootDir: refused })
  expect(snapshotOf(fixture(''))).toBe(before)
})

it('reads the file list from an include a config inherits through extends', () => {
  const result = checked(configFixture('inherited'))
  expect(result).toEqual({ ok: true, files: 1, findings: [] })
})

it('follows references printed by tsc --showConfig and ignores files outside the package', () => {
  const result = checked(configFixture('references'))
  expect(result).toEqual({ ok: true, files: 1, findings: [] })
})

it('resolves `paths` as tsc does: per config, from the declaring directory, trying each target', () => {
  const result = checked(configFixture('paths'))
  expect(result.files).toBe(2)
  // `app` reaches the real constructor through its second target; `other` maps the same pattern to a local object.
  expect(result.findings.map((finding) => [finding.file, finding.rule])).toEqual([['app/src/two.ts', 'one-boundary']])
})

it('refuses a config whose parent cannot be read', () => {
  const result = checked(configFixture('missing-parent'))
  expect(result.ok).toBe(false)
  expect(result.files).toBe(0)
  expect(result.findings).toHaveLength(1)
  expect(result.findings[0]?.rule).toBe('config')
  expect(result.findings[0]?.file).toBe('tsconfig.json')
  expect(result.findings[0]?.found).toContain('tsc --showConfig failed')
  expect(result.findings[0]?.found).toContain('absent.base.json')
})

it('refuses a tsconfig with an empty source list', () => {
  const result = checked(configFixture('empty'))
  expect(result.ok).toBe(false)
  expect(result.files).toBe(0)
  expect(result.findings).toHaveLength(1)
  expect(result.findings[0]?.rule).toBe('config')
  expect(result.findings[0]?.found).toContain('TS18003')
})

it('refuses a package with no readable tsc', () => {
  const directory = mkdtempSync(join(tmpdir(), 'module-check-no-tsc-'))
  try {
    mkdirSync(join(directory, 'src'))
    writeFileSync(join(directory, 'tsconfig.json'), JSON.stringify({ include: ['src'] }))
    writeFileSync(join(directory, 'src/ok.ts'), 'export const ok = true\n')
    const result = checkPackage({ rootDir: directory })
    expect(result.ok).toBe(false)
    expect(result.files).toBe(0)
    expect(result.findings[0]?.rule).toBe('config')
    expect(result.findings[0]?.found).toContain('cannot find tsc')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
