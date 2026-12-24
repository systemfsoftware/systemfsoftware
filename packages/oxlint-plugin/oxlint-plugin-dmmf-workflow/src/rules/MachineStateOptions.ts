import type { Context, ESTree } from '@oxlint/plugins'
import { originFinalMember, originFirstMember, resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'
import { MACHINE_IMPORT_NAME, WORKFLOW_SOURCE } from '@systemfsoftware/oxlint-make-boundary'
import { variableOf } from './ReferenceClassification.js'

interface ExpressionWrapper {
  readonly expression: ESTree.Node
}

interface PropertyLike {
  readonly computed: boolean
  readonly key: ESTree.Node
  readonly value: ESTree.Node | null
}

const TS_EXPRESSION_WRAPPERS: Readonly<Record<string, true>> = {
  TSAsExpression: true,
  TSSatisfiesExpression: true,
  TSNonNullExpression: true,
  TSTypeAssertion: true,
  TSInstantiationExpression: true,
}

const isWalkable = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isNodeLike = (value: unknown): value is ESTree.Node => isWalkable(value) && typeof value['type'] === 'string'

const isExpressionWrapper = (value: unknown): value is ExpressionWrapper & ESTree.Node =>
  isWalkable(value) && typeof value['type'] === 'string' && TS_EXPRESSION_WRAPPERS[value['type']] === true &&
  isNodeLike(value['expression'])

export const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  let current: ESTree.Node = node
  while (isExpressionWrapper(current)) current = current.expression
  return current
}

const propertyKeyName = (property: { readonly computed: boolean; readonly key: ESTree.Node }): string | null => {
  const key = property.key
  if (!property.computed && key.type === 'Identifier') return key.name
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return null
}

const propertiesOf = (object: ESTree.ObjectExpression): ReadonlyArray<PropertyLike> => {
  const properties: PropertyLike[] = []
  for (const property of object.properties) {
    if (!isWalkable(property) || property['type'] !== 'Property' || !isNodeLike(property['key'])) continue
    const value = property['value']
    properties.push({
      computed: property['computed'] === true,
      key: property['key'],
      value: isNodeLike(value) ? value : null,
    })
  }
  return properties
}

export const machineStateMemberOf = (node: ESTree.Node, context: Context): string | null => {
  const origin = resolveImportOrigin(node, context.sourceCode.getScope)
  if (origin === null || origin.source !== WORKFLOW_SOURCE) return null
  if (originFirstMember(origin) !== MACHINE_IMPORT_NAME) return null
  const member = originFinalMember(origin)
  return member === 'work' || member === 'wait' ? member : null
}

/** A same-file object literal an expression names: inline, through a const binding, or through aliases. */
export const objectExpressionOf = (
  node: ESTree.Node,
  context: Context,
  seen: ReadonlySet<ESTree.Node>,
): ESTree.ObjectExpression | null => {
  const current = unwrapExpression(node)
  if (seen.has(current)) return null
  if (current.type === 'ObjectExpression') return current
  if (current.type !== 'Identifier') return null
  const variable = variableOf(current, context.sourceCode.getScope)
  if (variable === null) return null
  const nextSeen = new Set(seen).add(current)
  for (const definition of variable.defs) {
    if (definition.type !== 'Variable') continue
    const declaration = definition.parent
    if (declaration === null || declaration.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue
    const declarator = definition.node
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) continue
    const found = objectExpressionOf(declarator.init, context, nextSeen)
    if (found !== null) return found
  }
  return null
}

/** Every property value of an object literal, including same-file spreads. */
export const propertyValuesOf = (
  object: ESTree.ObjectExpression,
  context: Context,
  seen: ReadonlySet<ESTree.Node>,
): ReadonlyArray<ESTree.Node> => {
  if (seen.has(object)) return []
  const nextSeen = new Set(seen).add(object)
  const values: ESTree.Node[] = []
  for (const property of object.properties) {
    if (isWalkable(property) && property['type'] === 'Property') {
      const value = property['value']
      if (isNodeLike(value)) values.push(value)
      continue
    }
    if (isWalkable(property) && property['type'] === 'SpreadElement') {
      const argument = property['argument']
      if (!isNodeLike(argument)) continue
      const spreadObject = objectExpressionOf(argument, context, new Set())
      if (spreadObject !== null) values.push(...propertyValuesOf(spreadObject, context, nextSeen))
    }
  }
  return values
}

export const namedPropertyValue = (
  object: ESTree.ObjectExpression,
  name: string,
  context: Context,
): ESTree.Node | null => {
  for (const property of propertiesOf(object)) {
    if (propertyKeyName(property) === name) return property.value
  }
  for (const property of object.properties) {
    if (!isWalkable(property) || property['type'] !== 'SpreadElement') continue
    const argument = property['argument']
    if (!isNodeLike(argument)) continue
    const spreadObject = objectExpressionOf(argument, context, new Set())
    const found = spreadObject === null ? null : namedPropertyValue(spreadObject, name, context)
    if (found !== null) return found
  }
  return null
}

export const machineStateOptionsOf = (
  call: ESTree.CallExpression,
  context: Context,
): ESTree.ObjectExpression | null => {
  const options = call.arguments[1]
  if (options === undefined || options.type === 'SpreadElement') return null
  return objectExpressionOf(options, context, new Set())
}

/** The same-file node a handler expression names: an inline function, a function declaration, or a const initializer. */
export const handlerNodeOf = (
  node: ESTree.Node,
  context: Context,
  seen: ReadonlySet<ESTree.Node>,
): ESTree.Node | null => {
  const current = unwrapExpression(node)
  if (seen.has(current)) return null
  if (
    current.type === 'ArrowFunctionExpression' || current.type === 'FunctionExpression' ||
    current.type === 'FunctionDeclaration' || current.type === 'CallExpression'
  ) {
    return current
  }
  if (current.type !== 'Identifier') return null
  const variable = variableOf(current, context.sourceCode.getScope)
  if (variable === null) return null
  const nextSeen = new Set(seen).add(current)
  for (const definition of variable.defs) {
    if (definition.type === 'FunctionName' && definition.node.type === 'FunctionDeclaration') {
      return definition.node
    }
    if (definition.type !== 'Variable') continue
    const declaration = definition.parent
    if (declaration === null || declaration.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue
    const declarator = definition.node
    if (declarator.type !== 'VariableDeclarator' || declarator.init === null) continue
    const init = unwrapExpression(declarator.init)
    if (init.type === 'Identifier') {
      const followed = handlerNodeOf(init, context, nextSeen)
      if (followed !== null) return followed
      continue
    }
    return init
  }
  return null
}
