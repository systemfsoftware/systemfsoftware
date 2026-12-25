import type { Origin } from './origin.js'

export type BoundaryKind = 'decision' | 'machine' | 'service' | 'layer' | 'table'

/**
 * What a library name or a call of it stands for. The first five are boundaries; a `layer-consumer`
 * takes a layer and returns something else; the rest only make a constructor, so calling their result
 * is the boundary.
 */
export type Construct = BoundaryKind | 'layer-consumer' | 'service-factory' | 'table-factory' | 'schema'

const TABLES = new Set(['pgTable', 'mysqlTable', 'sqliteTable', 'singlestoreTable', 'gelTable'])
const TABLE_FACTORIES = new Set(Array.from(TABLES, (table) => `${table}Creator`))
const SCHEMAS = new Set(['pgSchema', 'mysqlSchema', 'singlestoreSchema', 'gelSchema'])
const LAYER_CONSUMERS = new Set([
  'build',
  'buildWithMemoMap',
  'buildWithScope',
  'forkMemoMap',
  'forkMemoMapUnsafe',
  'isLayer',
  'launch',
  'makeMemoMap',
  'makeMemoMapUnsafe',
])

export const libraryConstructOf = (origin: Extract<Origin, { kind: 'library' }>): Construct | null => {
  const { packageName, subpath, path } = origin
  const name = path.join('.')
  if (packageName === '@systemfsoftware/effect-machine') {
    if (name === 'Workflow.make') return 'decision'
    if (name === 'Machine.make') return 'machine'
    return name === 'Machine.Service' ? 'service-factory' : null
  }
  if (packageName === 'effect') {
    if (subpath === 'workflow' && name === 'Workflow.make') return 'machine'
    if (subpath === 'workflow/Workflow' && name === 'make') return 'machine'
    if ((subpath === '' && name === 'Context.Service') || (subpath === 'Context' && name === 'Service')) {
      return 'service-factory'
    }
    const member = subpath === '' && path[0] === 'Layer' ? path[1] : subpath === 'Layer' ? path[0] : undefined
    if (member === undefined) return null
    return LAYER_CONSUMERS.has(member) ? 'layer-consumer' : 'layer'
  }
  const [first, second] = path.at(-1) === 'withRLS' ? path.slice(-2) : path.slice(-1)
  if (first === undefined) return null
  if (TABLES.has(first)) return 'table'
  if (second !== undefined) return null
  if (TABLE_FACTORIES.has(first)) return 'table-factory'
  return SCHEMAS.has(first) ? 'schema' : null
}
