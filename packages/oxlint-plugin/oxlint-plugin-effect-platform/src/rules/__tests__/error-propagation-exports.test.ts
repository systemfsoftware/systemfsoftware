import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  DEFECT_EXPORTS,
  FORCED_ANSWER_EXPORTS,
  LOST_CAUSE_CALLBACK_EXPORTS,
  LOST_CAUSE_SWALLOW_EXPORTS,
} from '../error-propagation.config.js'

const EXPORT_LISTS: ReadonlyArray<readonly [string, ReadonlySet<string>]> = [
  ['DEFECT_EXPORTS', DEFECT_EXPORTS],
  ['FORCED_ANSWER_EXPORTS', FORCED_ANSWER_EXPORTS],
  ['LOST_CAUSE_CALLBACK_EXPORTS', LOST_CAUSE_CALLBACK_EXPORTS],
  ['LOST_CAUSE_SWALLOW_EXPORTS', LOST_CAUSE_SWALLOW_EXPORTS],
]

interface EffectExportEntry {
  readonly entry: string
  readonly exportName: string
  readonly isFunction: boolean
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const effectPackageJsonPath = createRequire(import.meta.url).resolve('effect/package.json')
const effectPackageJson: unknown = JSON.parse(fs.readFileSync(effectPackageJsonPath, 'utf8'))
const effectExports = isRecord(effectPackageJson) ? effectPackageJson['exports'] : null
if (!isRecord(effectExports)) throw new Error('effect/package.json has no exports map')

const effectDistDirectory = path.join(path.dirname(effectPackageJsonPath), 'dist')
const blockedExportPatterns = Object.entries(effectExports)
  .filter(([, target]) => target === null)
  .map(([key]) => new RegExp(`^${key.slice(2).replaceAll('*', '.*')}$`))

const publicEffectExports = async (): Promise<ReadonlyArray<EffectExportEntry>> => {
  const files = fs
    .globSync('**/*.js', { cwd: effectDistDirectory })
    .filter((file) => !file.split('/').includes('internal'))
    .filter((file) => !file.split('/').includes('testing'))
    .filter((file) => !blockedExportPatterns.some((pattern) => pattern.test(file.slice(0, -3))))
  const modules = await Promise.all(
    files.map(async (file) => {
      const subpath = file.slice(0, -3)
      const moduleExports: Readonly<Record<string, unknown>> = await import(`effect/${subpath}`)
      return Object.entries(moduleExports).map(([exportName, value]) => ({
        entry: `${subpath}/${exportName}`,
        exportName,
        isFunction: typeof value === 'function',
      }))
    }),
  )
  return modules.flat()
}

const foundEffectExports = publicEffectExports()

const checkedEntries = (): ReadonlyArray<{ readonly listName: string; readonly entry: string }> =>
  EXPORT_LISTS.flatMap(([listName, list]) => [...list].map((entry) => ({ listName, entry })))

const missingEffectExports = async (): Promise<ReadonlyArray<string>> => {
  const exported = new Set((await foundEffectExports).map(({ entry }) => entry))
  return checkedEntries().flatMap(({ listName, entry }) => exported.has(entry) ? [] : [`${listName}.${entry}`])
}

const isDefectFunctionName = (name: string): boolean =>
  name === 'die' || name.startsWith('dieSync') || name.startsWith('dieMessage') || name.startsWith('orDie')

const isForcedAnswerFunctionName = (name: string): boolean => name.startsWith('getOrThrow')

const unlistedEffectExports = async (): Promise<ReadonlyArray<string>> => {
  const found = await foundEffectExports
  return found
    .filter(({ exportName, isFunction }) =>
      isFunction && (isDefectFunctionName(exportName) || isForcedAnswerFunctionName(exportName))
    )
    .filter(({ entry, exportName }) => {
      const expected = isDefectFunctionName(exportName) ? DEFECT_EXPORTS : FORCED_ANSWER_EXPORTS
      return !expected.has(entry)
    })
    .map(({ entry }) => entry)
    .sort()
}

describe('error-propagation config export lists', () => {
  it('Should_NameOnlyExportsThatExistInTheInstalledEffect', async () => {
    expect(await missingEffectExports()).toEqual([])
  })

  it('Should_ListEveryMatchingFunctionExportInTheInstalledEffect', async () => {
    expect(await unlistedEffectExports()).toEqual([])
  })
})
