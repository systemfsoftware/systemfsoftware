import type { Node } from 'oxc-parser'

export type Binding =
  | { readonly kind: 'top'; readonly name: string }
  | { readonly kind: 'import'; readonly name: string; readonly importIndex: number }
  /** `declaredBy` is the declarator, function or class that binds the name; `null` for a parameter and the like. */
  | { readonly kind: 'inner'; readonly name: string; readonly declaredBy: Node | null }

export interface Scope {
  readonly parent: Scope | null
  readonly bindings: Map<string, Binding>
  readonly functionScope: boolean
}

export const resolveBinding = (scope: Scope, name: string): Binding | null => {
  let current: Scope | null = scope
  while (current !== null) {
    const found = current.bindings.get(name)
    if (found !== undefined) return found
    current = current.parent
  }
  return null
}

export const nearestFunctionScope = (scope: Scope): Scope => {
  let current = scope
  while (!current.functionScope && current.parent !== null) current = current.parent
  return current
}

export const declareName = (scope: Scope, name: string, binding: Binding): void => {
  if (!scope.bindings.has(name)) scope.bindings.set(name, binding)
}
