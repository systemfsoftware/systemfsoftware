import type { ESTree } from '@oxlint/plugins'

/** The scope-lookup closure (`context.sourceCode.getScope`). */
export type GetScope = (node: ESTree.Node) => unknown

export type IdentifierNode = ESTree.Node & { readonly type: 'Identifier'; readonly name: string }

export interface DefinitionLike {
  readonly node: ESTree.Node
}

export interface VariableLike {
  readonly defs: readonly DefinitionLike[]
  readonly identifiers: readonly ESTree.Node[]
  readonly references: readonly ScopeReference[]
}

export interface ScopeReference {
  readonly identifier: ESTree.Node
  readonly resolved: VariableLike | null
}

export interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly references: readonly ScopeReference[]
}

export const isIdentifierNode = (node: ESTree.Node): node is IdentifierNode => node.type === 'Identifier'

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'references' in value && 'upper' in value

const referenceOf = (identifier: IdentifierNode, getScope: GetScope): ScopeReference | undefined => {
  const scopeValue: unknown = getScope(identifier)
  if (!isScopeLike(scopeValue)) return undefined
  for (let scope: ScopeLike | null = scopeValue; scope !== null; scope = scope.upper) {
    const found = scope.references.find((reference) => reference.identifier === identifier)
    if (found !== undefined) return found
  }
  return undefined
}

export const variableOfReference = (identifier: IdentifierNode, getScope: GetScope): VariableLike | null =>
  referenceOf(identifier, getScope)?.resolved ?? null

export const isBindingIdentifier = (identifier: IdentifierNode, variable: VariableLike): boolean =>
  variable.identifiers.includes(identifier)

export const variableHasUse = (identifier: IdentifierNode, variable: VariableLike): boolean =>
  variable.references.some((reference) => reference.identifier !== identifier)

/**
 * A reference the scope chain cannot resolve declares no binding in this module,
 * or resolves to a variable with no declaration (a configured global): it is the
 * global the process owns. A resolved reference — a parameter, a local
 * declaration, an import — is a port crossing the boundary and stays silent.
 */
export const isGlobalReference = (identifier: IdentifierNode, getScope: GetScope): boolean => {
  const reference = referenceOf(identifier, getScope)
  if (reference === undefined) return true
  return reference.resolved === null || reference.resolved.defs.length === 0
}
