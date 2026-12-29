import { checkPackage, formatFinding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const directoryOf = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))
const results = new Map<string, ReturnType<typeof checkPackage>>()
const checked = (name: string): ReturnType<typeof checkPackage> => {
  const cached = results.get(name)
  if (cached !== undefined) return cached
  const result = checkPackage({ rootDir: directoryOf(name) })
  results.set(name, result)
  return result
}

// Every other file of the fixture has a second reader, is public, or holds more than a shape.
const JOINS: Readonly<Record<string, string>> = {
  'src/address.schema.ts': 'src/customer.schema.ts',
  'src/customer.schema.ts': 'src/customer.ts',
  'src/left.types.ts': 'src/right.types.ts',
  'src/order-total.schema.ts': 'src/order-total.ts',
  'src/passed-on.types.ts': 'src/passed-on.ts',
  'src/price-line.types.ts': 'src/price-line.ts',
}

it('refuses each file that only declares a shape for one reader, naming the reader, and no other file', () => {
  const { findings } = checked('check-converge')
  const joins = findings.filter((finding) => finding.rule === 'single-reader-shape')
  const others = findings.filter((finding) => !joins.includes(finding))
  expect(others.map(({ file, rule }) => [file, rule])).toEqual([['src/two-shapes.types.ts', 'unrelated-exports']])
  expect(joins.map((finding) => [finding.file, /^only `(.+?)` reads/.exec(finding.found)?.[1]]))
    .toEqual(Object.entries(JOINS))
})

it('says to move the declarations unexported, or exported when the reader passes them on', () => {
  const lineFor = (file: string): string | undefined =>
    checked('check-converge').findings.filter((finding) => finding.file === file).map(formatFinding)[0]
  expect(lineFor('src/price-line.types.ts')).toBe(
    'src/price-line.types.ts:1:1 [single-reader-shape] found: only `src/price-line.ts` reads this file, which ' +
      'declares only types and schemas. fix: move its declarations into `src/price-line.ts` without `export`, drop ' +
      'the import, and delete this file.',
  )
  expect(lineFor('src/passed-on.types.ts')).toContain(
    'into `src/passed-on.ts` exporting only what `src/passed-on.ts` re-exports today',
  )
})

it('says nothing of a package whose entry leads to a built file, since any file may be public', () => {
  expect(checked('check-converge-built').findings).toEqual([])
})
