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

const checkedEntries = (): ReadonlyArray<{ readonly listName: string; readonly entry: string }> =>
  EXPORT_LISTS.flatMap(([listName, list]) => [...list].map((entry) => ({ listName, entry })))

const missingEffectExports = async (): Promise<ReadonlyArray<string>> => {
  const results = await Promise.all(
    checkedEntries().map(async ({ listName, entry }) => {
      const separator = entry.lastIndexOf('/')
      const moduleName = entry.slice(0, separator)
      const exportName = entry.slice(separator + 1)
      const moduleExports: object = await import(`effect/${moduleName}`)
      return Object.hasOwn(moduleExports, exportName) ? null : `${listName}.${entry}`
    }),
  )
  return results.filter((missing): missing is string => missing !== null)
}

describe('error-propagation config export lists', () => {
  it('Should_NameOnlyExportsThatExistInTheInstalledEffect', async () => {
    expect(await missingEffectExports()).toEqual([])
  })
})
