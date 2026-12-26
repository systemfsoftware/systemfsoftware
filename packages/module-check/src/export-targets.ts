import { isRecord } from './ast.js'

const DEFAULT_CONDITIONS = [
  '@systemfsoftware/source',
  'source',
  'import',
  'module',
  'default',
  'types',
  'require',
  'node',
] as const

const conditionsOf = (customConditions: readonly string[]): readonly string[] => {
  const conditions: string[] = []
  for (const condition of [...customConditions, ...DEFAULT_CONDITIONS]) {
    if (!conditions.includes(condition)) conditions.push(condition)
  }
  return conditions
}

const flattenTargets = (value: unknown, stem: string, conditions: readonly string[]): readonly string[] => {
  if (typeof value === 'string') return [value.replaceAll('*', stem)]
  if (Array.isArray(value)) return value.flatMap((item) => flattenTargets(item, stem, conditions))
  if (!isRecord(value)) return []
  const targets: string[] = []
  for (const condition of conditions) {
    if (condition in value) targets.push(...flattenTargets(value[condition], stem, conditions))
  }
  return targets
}

/** Every entry `exports` declares, by subpath, with the files it names; a pattern keeps its `*`. */
export const exportEntriesOf = (
  exportsField: unknown,
  customConditions: readonly string[],
): readonly (readonly [string, readonly string[]])[] => {
  const conditions = conditionsOf(customConditions)
  if (!isRecord(exportsField) || !Object.keys(exportsField).some((key) => key.startsWith('.'))) {
    return [['.', flattenTargets(exportsField, '*', conditions)]]
  }
  return Object.entries(exportsField).map(([key, value]) => [key, flattenTargets(value, '*', conditions)])
}

/** The files a manifest's `exports` or `imports` field names for a subpath, most wanted condition first. */
export const exportTargetsOf = (
  exportsField: unknown,
  subpath: string,
  customConditions: readonly string[],
): readonly string[] => {
  if (exportsField === undefined) return []
  const conditions = conditionsOf(customConditions)
  const keyed = isRecord(exportsField) &&
    Object.keys(exportsField).some((key) => key.startsWith('.') || key.startsWith('#'))
  if (!keyed) return subpath === '.' ? flattenTargets(exportsField, '', conditions) : []
  if (!isRecord(exportsField)) return []
  if (subpath in exportsField) return flattenTargets(exportsField[subpath], '', conditions)
  let best:
    | { readonly prefix: number; readonly suffix: number; readonly target: unknown; readonly stem: string }
    | undefined
  for (const [key, value] of Object.entries(exportsField)) {
    const star = key.indexOf('*')
    if (star < 0) continue
    const prefix = key.slice(0, star)
    const suffix = key.slice(star + 1)
    if (!subpath.startsWith(prefix) || !subpath.endsWith(suffix) || subpath.length < prefix.length + suffix.length) {
      continue
    }
    const stem = subpath.slice(prefix.length, subpath.length - suffix.length)
    if (
      best === undefined || prefix.length > best.prefix ||
      (prefix.length === best.prefix && suffix.length > best.suffix)
    ) {
      best = { prefix: prefix.length, suffix: suffix.length, target: value, stem }
    }
  }
  return best === undefined ? [] : flattenTargets(best.target, best.stem, conditions)
}
