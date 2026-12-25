import type { Origin } from '../origin.js'
import { samePath } from './decision-syntax.js'

export const isEffectExport = (origin: Origin, namespace: string, name: string): boolean => {
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return false
  if (samePath(origin.path, [namespace, name])) return true
  return origin.path.length === 1 && origin.path[0] === name && origin.subpath === namespace
}

const isFunctionExport = (origin: Origin, name: string): boolean =>
  isEffectExport(origin, 'Function', name) ||
  (origin.kind === 'library' && origin.packageName === 'effect' && origin.subpath === '' &&
    samePath(origin.path, [name]))

export const isEffectPipe = (origin: Origin): boolean => isFunctionExport(origin, 'pipe')
export const isEffectFlow = (origin: Origin): boolean => isFunctionExport(origin, 'flow')

const exportNameOf = (origin: Origin, namespace: string): string | null => {
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return null
  const name = origin.path[origin.path.length - 1]
  if (name === undefined) return null
  return isEffectExport(origin, namespace, name) ? name : null
}

export const schemaExportNameOf = (origin: Origin): string | null => exportNameOf(origin, 'Schema')
export const matchExportNameOf = (origin: Origin): string | null => exportNameOf(origin, 'Match')

export type MatchStep = 'value' | 'closed' | 'open' | 'partial'

const MATCH_CLOSED: ReadonlySet<string> = new Set(['exhaustive', 'tagsExhaustive', 'orElseAbsurd'])
const MATCH_OPEN: ReadonlySet<string> = new Set(['orElse', 'option', 'result'])

export const matchStepOfName = (name: string | null): MatchStep | null => {
  if (name === null) return null
  if (name === 'value') return 'value'
  if (MATCH_CLOSED.has(name)) return 'closed'
  if (MATCH_OPEN.has(name)) return 'open'
  return 'partial'
}

export type EffectHandler = 'catchTag' | 'catchTags' | 'catch-all'

const CATCH_ALL_EFFECT: ReadonlySet<string> = new Set([
  'orDie',
  'ignore',
  'ignoreCause',
  'runSync',
  'runSyncExit',
  'runSyncExitWith',
  'runSyncWith',
  'runPromise',
  'runPromiseExit',
  'runPromiseExitWith',
  'runPromiseWith',
  'runFork',
  'runForkWith',
  'runCallback',
  'runCallbackWith',
  'catch',
  'catchEager',
  'match',
  'matchEffect',
  'matchCause',
  'matchCauseEffect',
  'result',
  'option',
  'exit',
  'orElseSucceed',
  'catchCause',
  'catchCauseIf',
  'catchCauseFilter',
  'catchIf',
  'catchFilter',
  'sandbox',
])

export const effectExportNameOf = (origin: Origin): string | null => exportNameOf(origin, 'Effect')

export const effectHandlerOf = (origin: Origin): EffectHandler | null => {
  const name = effectExportNameOf(origin)
  if (name === 'catchTag' || name === 'catchTags') return name
  return name !== null && CATCH_ALL_EFFECT.has(name) ? 'catch-all' : null
}

const RESULT_OPTION_FORCED: ReadonlySet<string> = new Set([
  'getSuccess',
  'getFailure',
  'getOrThrow',
  'getOrThrowWith',
  'getOrNull',
  'getOrUndefined',
  'getOrElse',
])

const RESULT_OPTION_PREDICATE: ReadonlySet<string> = new Set([
  'isSuccess',
  'isFailure',
  'isSome',
  'isNone',
])

const PREDICATE_TESTS: ReadonlySet<string> = new Set(['isTagged', 'hasProperty'])

const resultOrOptionName = (origin: Origin): string | null =>
  exportNameOf(origin, 'Result') ?? exportNameOf(origin, 'Option')

export const isForcedAnswer = (origin: Origin): boolean => {
  const name = resultOrOptionName(origin)
  return name !== null && RESULT_OPTION_FORCED.has(name)
}

export const isPredicateAnswer = (origin: Origin): boolean => {
  if (isEffectExport(origin, 'Schema', 'is')) return true
  const test = exportNameOf(origin, 'Predicate')
  if (test !== null) return PREDICATE_TESTS.has(test)
  const name = resultOrOptionName(origin)
  return name !== null && RESULT_OPTION_PREDICATE.has(name)
}
