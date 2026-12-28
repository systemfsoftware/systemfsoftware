import type { ESTree } from '@oxlint/plugins'

export type GetScope = (node: ESTree.Node) => unknown

export interface DefinitionLike {
  readonly type: string
  readonly node: ESTree.Node
  readonly parent?: ESTree.Node | null
}

interface VariableLike {
  readonly defs: readonly DefinitionLike[]
}

interface ReferenceLike {
  readonly identifier: ESTree.Node
  readonly resolved: VariableLike | null
}

interface ScopeLike {
  readonly references: readonly ReferenceLike[]
  readonly upper: unknown
}

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'references' in value && 'upper' in value

const VALUE_DEFINITIONS: ReadonlySet<string> = new Set([
  'ImportBinding',
  'Variable',
  'FunctionName',
  'ClassName',
  'Parameter',
])

export const definitionOf = (identifier: ESTree.Node, getScope: GetScope): DefinitionLike | undefined => {
  for (let scope: unknown = getScope(identifier); isScopeLike(scope); scope = scope.upper) {
    const reference = scope.references.find((candidate) => candidate.identifier === identifier)
    if (reference === undefined) continue
    const defs = reference.resolved?.defs ?? []
    return defs.find((definition) => VALUE_DEFINITIONS.has(definition.type)) ?? defs[0]
  }
  return undefined
}

const WRAPPERS: ReadonlySet<string> = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
])

const isNode = (value: unknown): value is ESTree.Node =>
  typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'

export const unwrap = (node: ESTree.Node): ESTree.Node => {
  if (!WRAPPERS.has(node.type) || !('expression' in node)) return node
  const inner: unknown = node.expression
  return isNode(inner) ? unwrap(inner) : node
}

const NOT_OPTIONS: ReadonlySet<string> = new Set([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'CallExpression',
  'ArrayExpression',
  'MemberExpression',
  'Literal',
  'TemplateLiteral',
])

export type OptionRead =
  | { readonly _tag: 'Found'; readonly node: ESTree.Node }
  | { readonly _tag: 'Unreadable' }
  | { readonly _tag: 'None' }

const optionInObject = (object: ESTree.ObjectExpression, name: string): OptionRead => {
  let opaque = false
  for (const property of object.properties) {
    if (property.type !== 'Property') {
      opaque = true
      continue
    }
    if (property.computed) {
      if (property.key.type === 'Literal' && property.key.value === name) {
        return { _tag: 'Found', node: property.value }
      }
      opaque = true
      continue
    }
    const key = property.key.type === 'Identifier'
      ? property.key.name
      : property.key.type === 'Literal'
      ? property.key.value
      : undefined
    if (key === name) return { _tag: 'Found', node: property.value }
  }
  return opaque ? { _tag: 'Unreadable' } : { _tag: 'None' }
}

const optionsObjectOf = (raw: ESTree.Node, getScope: GetScope): ESTree.ObjectExpression | 'opaque' | undefined => {
  const argument = unwrap(raw)
  if (argument.type === 'ObjectExpression') return argument
  if (argument.type !== 'Identifier') return undefined
  const definition = definitionOf(argument, getScope)
  if (definition?.type !== 'Variable' || definition.node.type !== 'VariableDeclarator') return undefined
  const declaration = definition.parent
  const init = definition.node.init === null || definition.node.init === undefined
    ? undefined
    : unwrap(definition.node.init)
  if (init !== undefined && NOT_OPTIONS.has(init.type)) return undefined
  if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') return 'opaque'
  return init?.type === 'ObjectExpression' ? init : 'opaque'
}

/** Reads option `name` of an `it.prop` call, through a const options variable. */
export const propOptionOf = (call: ESTree.CallExpression, name: string, getScope: GetScope): OptionRead => {
  let read: OptionRead = { _tag: 'None' }
  for (const argument of call.arguments) {
    const object = optionsObjectOf(argument, getScope)
    if (object === undefined) continue
    if (object === 'opaque') {
      read = { _tag: 'Unreadable' }
      continue
    }
    const found = optionInObject(object, name)
    if (found._tag === 'Found') return found
    if (found._tag === 'Unreadable') read = found
  }
  return read
}
