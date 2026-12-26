import { checkPackage, type Finding } from '@systemfsoftware/module-check'
import * as fc from 'fast-check'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

type Kind = 'schema' | 'type' | 'function' | 'layer'

interface Declaration {
  readonly name: string
  readonly kind: Kind
  readonly home: number
  readonly exported: boolean
  readonly uses: readonly string[]
}

// Under this package, so that `tsc` is found the way a real package finds it.
const cache = fileURLToPath(new URL('../node_modules/.cache/', import.meta.url))

const isValue = (declaration: Declaration): boolean => declaration.kind !== 'type'

const textOf = (declaration: Declaration, all: readonly Declaration[]): string => {
  const used = declaration.uses.flatMap((name) => all.filter((other) => other.name === name))
  const values = used.filter(isValue).map((other) => other.name)
  const types = used.map((other) => isValue(other) ? `typeof ${other.name}` : other.name)
  const { kind, name } = declaration
  if (kind === 'type') return `type ${name} = readonly [${types.join(', ')}]`
  if (kind === 'schema') return `const ${name} = Schema.Struct({ ${values.join(', ')} })`
  if (kind === 'layer') return `const ${name} = Layer.succeed('${name}', [${values.join(', ')}])`
  return `const ${name} = (given: readonly [${types.join(', ')}]) => [given, ${values.join(', ')}]`
}

const sourceOf = (file: number, all: readonly Declaration[]): string => {
  const own = all.filter((declaration) => declaration.home === file)
  const imports = all.filter((other) => other.home !== file && own.some(({ uses }) => uses.includes(other.name)))
  return [
    `import { Layer, Schema } from 'effect'`,
    ...imports.map((other) => `import { ${other.name} } from './f${String(other.home)}.js'`),
    ...own.map((declaration) => {
      const isRead = all.some((other) => other.home !== file && other.uses.includes(declaration.name))
      return `${declaration.exported || isRead ? 'export ' : ''}${textOf(declaration, all)}`
    }),
  ].join('\n')
}

const findingsOf = (all: readonly Declaration[]): readonly Finding[] => {
  const rootDir = mkdtempSync(join(cache, 'converge-'))
  try {
    mkdirSync(join(rootDir, 'src'))
    writeFileSync(join(rootDir, 'package.json'), '{ "type": "module" }')
    writeFileSync(join(rootDir, 'tsconfig.json'), '{ "include": ["src"] }')
    for (const file of new Set(all.map(({ home }) => home))) {
      writeFileSync(join(rootDir, `src/f${String(file)}.ts`), sourceOf(file, all))
    }
    return checkPackage({ rootDir }).findings
  } finally {
    rmSync(rootDir, { recursive: true, force: true })
  }
}

const homeIn = (text: string): number => Number(/src\/f(\d+)\.ts/.exec(text)?.[1])

/** Does what a finding says: the declarations move to the reader, without `export`. */
const joined = (all: readonly Declaration[], finding: Finding): readonly Declaration[] => {
  const from = homeIn(finding.file)
  const to = homeIn(finding.found)
  return all.map((declaration) =>
    declaration.home === from ? { ...declaration, home: to, exported: false } : declaration
  )
}

const converges = (finding: Finding): boolean => finding.rule === 'single-reader-shape'
const divided = (findings: readonly Finding[]): readonly string[] =>
  findings.filter((finding) => !converges(finding)).map(({ file, rule }) => `${file} ${rule}`)

const FILES = 3

// The first file holds logic and the others mostly hold shapes, so that most groups have something to join.
const group = fc.array(
  fc.record({
    file: fc.nat({ max: FILES - 1 }),
    shape: fc.constantFrom<Kind>('schema', 'type'),
    logic: fc.constantFrom<Kind>('function', 'function', 'layer'),
    strays: fc.nat({ max: 9 }),
    exported: fc.boolean(),
    uses: fc.uniqueArray(fc.nat({ max: 8 }), { minLength: 1, maxLength: 3 }),
  }),
  { minLength: 3, maxLength: 9 },
)

// Each check starts `tsc`, so one package holds many groups of files that import nothing of each other.
const packages = fc.array(group, { minLength: 25, maxLength: 25 }).map((groups) =>
  groups.flatMap((drawn, number) =>
    drawn.map(({ file, shape, logic, strays, exported, uses }, index): Declaration => ({
      name: `D${String(number)}_${String(index)}`,
      kind: (file === 0) === (strays === 0) ? shape : logic,
      home: number * FILES + file,
      exported,
      uses: uses.filter((use) => use !== index && use < drawn.length)
        .map((use) => `D${String(number)}_${String(use)}`),
    }))
  )
)

it('never asks one file to divide and to join, and a join it asks for asks no file to divide', async () => {
  mkdirSync(cache, { recursive: true })
  let joins = 0
  await fc.assert(
    fc.property(packages, (drawn) => {
      let all: readonly Declaration[] = drawn
      let findings = findingsOf(all)
      while (findings.some(converges)) {
        const before = divided(findings)
        const asked = new Map(
          findings.filter(converges).map((finding) => [Math.floor(homeIn(finding.file) / FILES), finding]),
        )
        for (const finding of findings.filter(converges)) {
          expect(before.filter((line) => line.startsWith(`${finding.file} `))).toEqual([])
        }
        for (const finding of asked.values()) all = joined(all, finding)
        joins += asked.size
        findings = findingsOf(all)
        expect(before).toEqual(expect.arrayContaining([...divided(findings)]))
      }
    }),
    { numRuns: 8, endOnFailure: true },
  )
  expect(joins).toBeGreaterThan(0)
})
