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

type ExportTarget = string | null | { readonly [condition: string]: ExportTarget }

interface EffectPackageJson {
  readonly exports: Readonly<Record<string, ExportTarget>>
}

interface PublicModule {
  readonly subpath: string
  readonly specifier: string
}

interface FoundEffectExport {
  readonly entry: string
  readonly expectedList: 'DEFECT_EXPORTS' | 'FORCED_ANSWER_EXPORTS'
}

const effectPackageJsonPath = createRequire(import.meta.url).resolve('effect/package.json')
const effectPackageDir = path.dirname(effectPackageJsonPath)
const effectPackageJson = JSON.parse(fs.readFileSync(effectPackageJsonPath, 'utf8')) as EffectPackageJson
const effectExports = effectPackageJson.exports

const checkedEntries = (): ReadonlyArray<{ readonly listName: string; readonly entry: string }> =>
  EXPORT_LISTS.flatMap(([listName, list]) => [...list].map((entry) => ({ listName, entry })))

const runtimeTargets = (target: ExportTarget): ReadonlyArray<string> => {
  if (typeof target === 'string') return [target]
  if (target === null || typeof target !== 'object') return []
  return Object.entries(target).flatMap(([condition, nested]) => condition === 'types' ? [] : runtimeTargets(nested))
}

const wildcardStar = (pattern: string, subpath: string): string | null => {
  if (!pattern.includes('*')) return pattern === subpath ? '' : null
  const starIndex = pattern.indexOf('*')
  const prefix = pattern.slice(0, starIndex)
  const suffix = pattern.slice(starIndex + 1)
  if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix)) return null
  if (subpath.length < prefix.length + suffix.length) return null
  return subpath.slice(prefix.length, subpath.length - suffix.length)
}

const replaceTargetStar = (target: ExportTarget, star: string): ExportTarget => {
  if (typeof target === 'string') return target.replaceAll('*', star)
  if (target === null || typeof target !== 'object') return target
  return Object.fromEntries(
    Object.entries(target).map(([condition, nested]) => [condition, replaceTargetStar(nested, star)]),
  )
}

const patternRank = (key: string): readonly [number, number] => {
  const starIndex = key.indexOf('*')
  return [starIndex === -1 ? key.length : starIndex, key.length]
}

const resolveExportTarget = (subpath: string): ExportTarget | null => {
  const matches = Object.entries(effectExports).flatMap(([key, target]) => {
    const star = wildcardStar(key, subpath)
    if (star === null) return []
    const [baseLength, keyLength] = patternRank(key)
    return [{ key, target, star, baseLength, keyLength }]
  })
  matches.sort((left, right) => right.baseLength - left.baseLength || right.keyLength - left.keyLength)
  const best = matches[0]
  if (best === undefined || best.target === null) return null
  return replaceTargetStar(best.target, best.star)
}

const filesUnder = (directory: string): ReadonlyArray<string> =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) return filesUnder(fullPath)
    return entry.isFile() ? [fullPath] : []
  })

const exportResolvesToFile = (subpath: string, file: string): boolean => {
  const target = resolveExportTarget(subpath)
  if (target === null) return false
  return runtimeTargets(target).some(
    (candidate) => path.resolve(effectPackageDir, candidate) === path.resolve(file),
  )
}

const isTestOnlyModule = (subpath: string): boolean => subpath.split('/').includes('testing')

const collectPublicModules = (): ReadonlyArray<PublicModule> => {
  const subpaths = new Set<string>()
  for (const [key, target] of Object.entries(effectExports)) {
    if (key === './package.json') continue
    if (!key.includes('*')) {
      if (resolveExportTarget(key) !== null && runtimeTargets(target).length > 0) subpaths.add(key)
      continue
    }
    for (const rawTarget of runtimeTargets(target)) {
      if (!rawTarget.includes('*')) continue
      const starIndex = rawTarget.indexOf('*')
      const prefix = rawTarget.slice(0, starIndex)
      const suffix = rawTarget.slice(starIndex + 1)
      if (!prefix.endsWith('/')) continue
      const baseDirectory = path.resolve(effectPackageDir, prefix)
      if (!fs.existsSync(baseDirectory)) continue
      for (const file of filesUnder(baseDirectory)) {
        const relativePath = path.relative(baseDirectory, file).split(path.sep).join('/')
        if (!relativePath.endsWith(suffix)) continue
        const star = relativePath.slice(0, relativePath.length - suffix.length)
        const subpath = key.replace('*', star)
        if (exportResolvesToFile(subpath, file)) subpaths.add(subpath)
      }
    }
  }
  return [...subpaths]
    .filter((subpath) => !isTestOnlyModule(subpath))
    .sort()
    .map((subpath) => ({ subpath, specifier: subpath === '.' ? 'effect' : `effect/${subpath.slice(2)}` }))
}

const isDefectFunctionName = (name: string): boolean =>
  name === 'die' || name.startsWith('dieSync') || name.startsWith('dieMessage') || name.startsWith('orDie')

const isForcedAnswerFunctionName = (name: string): boolean => name.startsWith('getOrThrow')

const configEntryOf = (subpath: string, exportName: string): string => {
  if (subpath === '.') return exportName
  return `${subpath.slice(2)}/${exportName}`
}

const scanPublicEffectExports = async (): Promise<ReadonlyArray<FoundEffectExport>> => {
  const modules = await Promise.all(
    collectPublicModules().map(async ({ subpath, specifier }) => {
      const moduleExports: Readonly<Record<string, unknown>> = await import(specifier)
      return Object.entries(moduleExports).flatMap(([exportName, value]) => {
        if (typeof value !== 'function') return []
        const entry = configEntryOf(subpath, exportName)
        const found: FoundEffectExport[] = []
        if (isDefectFunctionName(exportName)) found.push({ entry, expectedList: 'DEFECT_EXPORTS' })
        if (isForcedAnswerFunctionName(exportName)) found.push({ entry, expectedList: 'FORCED_ANSWER_EXPORTS' })
        return found
      })
    }),
  )
  return modules.flat()
}

const unlistedEffectExports = async (): Promise<ReadonlyArray<string>> => {
  const found = await scanPublicEffectExports()
  return found
    .filter(({ entry, expectedList }) => {
      const expected = expectedList === 'DEFECT_EXPORTS' ? DEFECT_EXPORTS : FORCED_ANSWER_EXPORTS
      return !expected.has(entry)
    })
    .map(({ entry }) => entry)
    .sort()
}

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

  it('Should_ListEveryMatchingFunctionExportInTheInstalledEffect', async () => {
    expect(await unlistedEffectExports()).toEqual([])
  })
})
