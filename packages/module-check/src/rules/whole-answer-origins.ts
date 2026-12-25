import type { Origin } from '../model.js'
import { samePath } from './decision-syntax.js'

export const isEffectExport = (origin: Origin, namespace: string, name: string): boolean => {
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return false
  if (samePath(origin.path, [namespace, name])) return true
  return origin.path.length === 1 && origin.path[0] === name && origin.subpath === namespace
}

export const isEffectPipe = (origin: Origin): boolean => {
  if (isEffectExport(origin, 'Function', 'pipe')) return true
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return false
  return origin.path.length === 1 && origin.path[0] === 'pipe' && origin.subpath === ''
}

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

export type EffectHandlerKind = 'named' | 'forced' | 'swallowed'

const FORCED_EFFECT: ReadonlySet<string> = new Set([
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
])

const SWALLOWED_EFFECT: ReadonlySet<string> = new Set([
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

const NAMED_EFFECT: ReadonlySet<string> = new Set([
  'catchTag',
  'catchTags',
  'catchReason',
  'catchReasons',
])

export const effectHandlerKindOf = (origin: Origin): EffectHandlerKind | null => {
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return null
  const name = origin.path[origin.path.length - 1]
  if (name === undefined || !isEffectExport(origin, 'Effect', name)) return null
  if (NAMED_EFFECT.has(name)) return 'named'
  if (FORCED_EFFECT.has(name)) return 'forced'
  if (SWALLOWED_EFFECT.has(name)) return 'swallowed'
  return null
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

const resultOrOptionName = (origin: Origin): string | null => {
  if (origin.kind !== 'library' || origin.packageName !== 'effect') return null
  const name = origin.path[origin.path.length - 1]
  if (name === undefined) return null
  if (isEffectExport(origin, 'Result', name) || isEffectExport(origin, 'Option', name)) return name
  return null
}

export const forcedAnswerOf = (origin: Origin): string | null => {
  const name = resultOrOptionName(origin)
  return name !== null && RESULT_OPTION_FORCED.has(name) ? name : null
}

export const predicateAnswerOf = (origin: Origin): string | null => {
  const name = resultOrOptionName(origin)
  return name !== null && RESULT_OPTION_PREDICATE.has(name) ? name : null
}
