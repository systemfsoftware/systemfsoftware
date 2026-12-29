import type { ESTree } from '@oxlint/plugins'
import {
  effectModulePath,
  isEffectBarrel,
  isImportMetaVitestTest,
  isInsideConsequent,
  resolveImportOrigin,
} from '@systemfsoftware/oxlint-import-origin'

export type GetScope = (node: ESTree.Node) => unknown

const originPath = (source: string, importedName: string | null, path: readonly string[]): string | null => {
  if (source === 'effect' || source.startsWith('effect/')) {
    const barrel = isEffectBarrel(source)
    if (barrel && importedName === null) {
      if (source !== 'effect' || path.length === 0) return null
      return path.join('/')
    }
    const module = effectModulePath(source, importedName)
    if (module === null) return null
    const members = barrel ? path : importedName === null ? path : [importedName, ...path]
    return [module, ...members].join('/')
  }
  const members = importedName === null ? path : [importedName, ...path]
  return members.length === 0 ? source : `${source}/${members.join('/')}`
}

/** The normalized module/member path an expression denotes, or null when it is not an import origin. */
export const originPathOf = (node: ESTree.Node, getScope: GetScope): string | null => {
  const origin = resolveImportOrigin(node, getScope)
  return origin === null ? null : originPath(origin.source, origin.importedName, origin.path)
}

export const isInSourceTest = (node: ESTree.Node): boolean => {
  for (let current: ESTree.Node | null = node.parent ?? null; current !== null; current = current.parent ?? null) {
    if (
      current.type === 'IfStatement' &&
      isImportMetaVitestTest(current.test) &&
      isInsideConsequent(node, current.consequent)
    ) return true
  }
  return false
}

export const isExemptErrorSource = (filename: string): boolean => {
  const normalized = filename.replace(/\\/g, '/')
  const segments = normalized.split('/')
  const basename = segments[segments.length - 1] ?? ''
  if (/\.(?:test|spec|tst)\.[cm]?tsx?$/.test(basename)) return true
  if (/\.stor(?:y|ies)\.[cm]?tsx?$/.test(basename)) return true
  if (/\.fixture\.[cm]?tsx?$/.test(basename)) return true
  return segments
    .slice(0, -1)
    .some((segment) =>
      segment === '__tests__' ||
      segment === 'tests' ||
      segment === '__fixtures__' ||
      segment === 'fixtures' ||
      segment === '__stories__' ||
      segment === 'testResources'
    )
}

export const isAstNode = (value: unknown): value is ESTree.Node => {
  if (typeof value !== 'object' || value === null || !('type' in value)) return false
  return typeof Reflect.get(value, 'type') === 'string'
}

export const childNodesOf = (node: ESTree.Node): readonly ESTree.Node[] => {
  const children: ESTree.Node[] = []
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue
    if (isAstNode(value)) {
      children.push(value)
      continue
    }
    if (!Array.isArray(value)) continue
    for (const item of value) {
      if (isAstNode(item)) children.push(item)
    }
  }
  return children
}

const WRAPPER_TYPES: ReadonlySet<string> = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
  'ParenthesizedExpression',
])

export const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  let current = node
  for (;;) {
    if (!WRAPPER_TYPES.has(current.type) || !('expression' in current)) return current
    const inner = current.expression
    if (!isAstNode(inner)) return current
    current = inner
  }
}

export const memberNameOf = (node: ESTree.MemberExpression): string | null => {
  if (node.computed) {
    if (node.property.type !== 'Literal') return null
    return typeof node.property.value === 'string' ? node.property.value : null
  }
  return node.property.type === 'Identifier' ? node.property.name : null
}

export const isFunctionNode = (
  node: ESTree.Node,
): node is ESTree.ArrowFunctionExpression | ESTree.Function =>
  node.type === 'ArrowFunctionExpression' ||
  node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression'

export const functionNodesOfCall = (call: ESTree.CallExpression): readonly ESTree.Node[] =>
  call.arguments.flatMap((argument) => isFunctionNode(unwrapExpression(argument)) ? [unwrapExpression(argument)] : [])

interface ScopeReference {
  readonly identifier: ESTree.Node
}

interface ScopeVariable {
  readonly references: readonly ScopeReference[]
}

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly set: ReadonlyMap<string, ScopeVariable>
}

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' &&
  value !== null &&
  'upper' in value &&
  'set' in value &&
  'references' in value

export const variableOfBinding = (identifier: ESTree.Node, getScope: GetScope): ScopeVariable | null => {
  if (identifier.type !== 'Identifier') return null
  const value: unknown = getScope(identifier)
  let scope: ScopeLike | null = isScopeLike(value) ? value : null
  while (scope !== null) {
    const variable = scope.set.get(identifier.name)
    if (variable !== undefined) return variable
    scope = scope.upper
  }
  return null
}

const bindingDeclaratorOf = (node: ESTree.Node): ESTree.VariableDeclarator | null => {
  let current = node
  for (;;) {
    const parent = current.parent
    if (parent === null) return null
    if (parent.type === 'VariableDeclarator') return parent.id === current ? parent : null
    if (parent.type === 'Property') {
      if (parent.value !== current && !(parent.shorthand && parent.key === current)) return null
      current = parent
      continue
    }
    if (parent.type === 'AssignmentPattern') {
      if (parent.left !== current) return null
      current = parent
      continue
    }
    if (parent.type === 'RestElement') {
      if (parent.argument !== current) return null
      current = parent
      continue
    }
    if (parent.type === 'ArrayPattern') {
      if (!parent.elements.some((element) => element === current)) return null
      current = parent
      continue
    }
    if (parent.type === 'ObjectPattern') {
      if (!parent.properties.some((property) => property === current)) return null
      current = parent
      continue
    }
    return null
  }
}

const isReferencedBinding = (node: ESTree.Node, getScope: GetScope): boolean => {
  if (bindingDeclaratorOf(node) === null) return false
  const variable = variableOfBinding(node, getScope)
  if (variable === null) return false
  return variable.references.some((reference) => reference.identifier !== node)
}

export const isReferencedAlias = (node: ESTree.Node, getScope: GetScope): boolean => {
  if (isReferencedBinding(node, getScope)) return true
  const parent = node.parent
  if (parent === null || parent.type !== 'VariableDeclarator' || parent.init !== node) return false
  if (parent.id.type !== 'Identifier') return false
  const variable = variableOfBinding(parent.id, getScope)
  if (variable === null) return false
  return variable.references.some((reference) => reference.identifier !== parent.id)
}

export const parameterBindings = (node: ESTree.Node | null): readonly ESTree.Node[] => {
  if (node === null) return []
  switch (node.type) {
    case 'Identifier':
      return [node]
    case 'AssignmentPattern':
      return parameterBindings(node.left)
    case 'RestElement':
      return parameterBindings(node.argument)
    case 'ArrayPattern':
      return node.elements.flatMap((element) => parameterBindings(element))
    case 'ObjectPattern':
      return node.properties.flatMap((property) =>
        property.type === 'RestElement'
          ? parameterBindings(property.argument)
          : parameterBindings(property.value)
      )
    case 'TSParameterProperty':
      return parameterBindings(node.parameter)
    default:
      return []
  }
}

const bindingNamesOf = (bindings: readonly ESTree.Node[]): ReadonlySet<string> =>
  new Set(bindings.flatMap((binding) => binding.type === 'Identifier' ? [binding.name] : []))

const nodeContainsIdentifierNamed = (node: ESTree.Node, names: ReadonlySet<string>): boolean => {
  if (names.size === 0) return false
  if (node.type === 'Identifier') return names.has(node.name)
  return childNodesOf(node).some((child) => nodeContainsIdentifierNamed(child, names))
}

export const callbackBindingStatus = (
  fn: ESTree.ArrowFunctionExpression | ESTree.Function,
  getScope: GetScope,
): 'no-parameter' | 'unused' | 'used' => {
  const bindings = fn.params.flatMap((parameter) => parameterBindings(parameter))
  if (bindings.length === 0) return 'no-parameter'
  let resolved = false
  for (const binding of bindings) {
    const variable = variableOfBinding(binding, getScope)
    if (variable === null) continue
    resolved = true
    if (variable.references.some((reference) => reference.identifier !== binding)) return 'used'
  }
  if (resolved) return 'unused'
  return fn.body !== null && nodeContainsIdentifierNamed(fn.body, bindingNamesOf(bindings)) ? 'used' : 'unused'
}

export const parameterReferenceNodes = (
  fn: ESTree.ArrowFunctionExpression | ESTree.Function,
  getScope: GetScope,
): ReadonlySet<ESTree.Node> => {
  const references = new Set<ESTree.Node>()
  for (const binding of fn.params.flatMap((parameter) => parameterBindings(parameter))) {
    const variable = variableOfBinding(binding, getScope)
    if (variable === null) continue
    for (const reference of variable.references) {
      if (reference.identifier !== binding) references.add(reference.identifier)
    }
  }
  return references
}

export const nodeContainsAny = (node: ESTree.Node, targets: ReadonlySet<ESTree.Node>): boolean => {
  if (targets.has(node)) return true
  return childNodesOf(node).some((child) => nodeContainsAny(child, targets))
}

export const returnExpressionsOf = (
  fn: ESTree.ArrowFunctionExpression | ESTree.Function,
): readonly ESTree.Node[] => {
  const body = fn.body
  if (body === null) return []
  if (body.type !== 'BlockStatement') return [body]
  const returns: ESTree.Node[] = []
  const visit = (node: ESTree.Node): void => {
    if (isFunctionNode(node)) return
    if (node.type === 'ReturnStatement' && node.argument !== null) returns.push(node.argument)
    for (const child of childNodesOf(node)) visit(child)
  }
  for (const child of childNodesOf(body)) visit(child)
  return returns
}

const isConstantExpression = (node: ESTree.Node): boolean => {
  const value = unwrapExpression(node)
  if (
    value.type === 'Literal' ||
    value.type === 'TemplateLiteral' && value.expressions.length === 0 ||
    value.type === 'Identifier' && (value.name === 'undefined' || value.name === 'NaN' || value.name === 'Infinity')
  ) {
    return true
  }
  if (value.type === 'UnaryExpression') return isConstantExpression(value.argument)
  if (value.type === 'ArrayExpression') {
    return value.elements.every((element) => element === null || isConstantExpression(element))
  }
  if (value.type === 'ObjectExpression') {
    return value.properties.every((property) =>
      property.type === 'Property' && !property.computed && isConstantExpression(property.value)
    )
  }
  return false
}

export const callbackAnswersWithConstant = (
  fn: ESTree.ArrowFunctionExpression | ESTree.Function,
  getScope: GetScope,
): boolean => {
  const bindings = fn.params.flatMap((parameter) => parameterBindings(parameter))
  const parameterReferences = parameterReferenceNodes(fn, getScope)
  const bindingNames = bindingNamesOf(bindings)
  return returnExpressionsOf(fn).some((expression) => {
    const value = unwrapExpression(expression)
    if (originPathOf(value, getScope) === 'Effect/void') return true
    if (value.type !== 'CallExpression') return false
    const origin = originPathOf(value.callee, getScope)
    if (origin === 'Effect/void') return true
    if (origin !== 'Effect/succeed') return false
    const [argument] = value.arguments
    if (argument === undefined) return true
    const unwrapped = unwrapExpression(argument)
    if (isConstantExpression(unwrapped)) return true
    if (parameterReferences.size > 0) return !nodeContainsAny(unwrapped, parameterReferences)
    return !nodeContainsIdentifierNamed(unwrapped, bindingNames)
  })
}

export const containsReportingCall = (node: ESTree.Node, getScope: GetScope): boolean => {
  if (node.type === 'CallExpression') {
    const origin = originPathOf(node.callee, getScope)
    if (
      origin === 'ErrorReporter/report' ||
      origin === '@systemfsoftware/effect-machine/Failure/bestEffort' ||
      origin === '@systemfsoftware/effect-machine/Failure/bestEffortOr'
    ) return true
  }
  return childNodesOf(node).some((child) => containsReportingCall(child, getScope))
}
