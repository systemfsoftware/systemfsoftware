import { checkPackage, type Finding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const fixture = fileURLToPath(new URL('./fixtures/workspace/packages/check-exports', import.meta.url))

// Every other file of the fixture is correct code and must pass.
const REFUSED: Readonly<Record<string, string>> = {
  'src/comment-only.ts': '(`formatMoney`), (`parseSku`)',
  'src/decorator-block-local.ts': '(`tag`), (`Box`)',
  'src/decorator-parameter.ts': '(`tag`), (`Box`)',
  'src/default-function.ts': '(`default`), (`formatMoney`)',
  'src/export-list.ts': '(`formatMoney`), (`readSku`)',
  'src/import-beside.ts': '(`orderId`), (`formatMoney`)',
  'src/infer-name.ts': '(`Item`), (`ElementOf`)',
  'src/mapped-key.ts': '(`Key`), (`Flags`)',
  'src/member-decorator-class-name.ts': '(`Name`), (`Box`)',
  'src/member-decorator-class-type.ts': '(`T`), (`Box`)',
  'src/namespace-beside.ts': '(`Money`), (`parseSku`)',
  'src/parameter-label.ts': '(`order`), (`Handler`)',
  'src/property-key.ts': '(`sku`), (`line`)',
  'src/reexport-beside.ts': '(`orderId`), (`formatMoney`)',
  'src/renamed.ts': '(`OrderId`), (`TrimValue`, `trimId`), (`Shelf`)',
  'src/shadowed.ts': '(`quantity`), (`total`)',
  'src/star-beside.ts': "(`* from './order-id.js'`), (`formatMoney`)",
  'src/two-errors.ts': '(`OutOfStock`), (`CardDeclined`)',
  'src/two-functions.ts': '(`parseSku`), (`formatMoney`)',
  'src/type-parameter.ts': '(`Item`), (`firstOf`)',
  'src/void-statement.ts': '(`formatMoney`), (`parseSku`)',
}

let checked: readonly Finding[] | undefined
const findings = (): readonly Finding[] => {
  checked ??= checkPackage({ rootDir: fixture }).findings
  return checked
}

const findingFor = (file: string): Finding => {
  const found = findings().find((finding) => finding.file === file)
  if (found === undefined) throw new Error(`no finding for ${file}`)
  return found
}

it('refuses each file whose exports form groups that share nothing, naming the groups, and no other file', () => {
  expect(findings().map((finding) => [finding.file, finding.rule, finding.found.split('other: ')[1]])).toEqual(
    Object.entries(REFUSED).map(([file, groups]) => [file, 'unrelated-exports', groups]),
  )
})

it('offers one exported union first, then a file for each group', () => {
  const { fix } = findingFor('src/two-errors.ts')
  expect(fix.indexOf('join them in one exported union')).toBeLessThan(fix.indexOf('its own file'))
  expect(fix).toContain('keep (`OutOfStock`) in this file and move (`CardDeclined`) to its own file')
})

it('tells a file that only renames imports to re-export them', () => {
  const { fix } = findingFor('src/renamed.ts')
  expect(fix).toContain('`export { Imported as A } from "..."`')
  expect(fix).toContain('`export type A = typeof import("...").Imported`')
  expect(fix).not.toContain('union')
})
