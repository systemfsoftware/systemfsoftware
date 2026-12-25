import type { Node } from 'oxc-parser'

export interface PatternPath {
  readonly kind: 'keys'
  readonly keys: readonly string[]
}

export const collectNames = (pattern: Node, out: string[]): void => {
  if (pattern.type === 'Identifier') {
    out.push(pattern.name)
    return
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.type === 'Property') collectNames(property.value, out)
      else collectNames(property.argument, out)
    }
    return
  }
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) if (element !== null) collectNames(element, out)
    return
  }
  if (pattern.type === 'AssignmentPattern') {
    collectNames(pattern.left, out)
    return
  }
  if (pattern.type === 'RestElement') {
    collectNames(pattern.argument, out)
    return
  }
  if (pattern.type === 'TSParameterProperty') collectNames(pattern.parameter, out)
}

export const findPatternPath = (pattern: Node, target: string, keys: string[]): PatternPath | 'rest' | null => {
  if (pattern.type === 'Identifier') return pattern.name === target ? { kind: 'keys', keys } : null
  if (pattern.type === 'AssignmentPattern') return findPatternPath(pattern.left, target, keys)
  if (pattern.type === 'TSParameterProperty') return findPatternPath(pattern.parameter, target, keys)
  if (pattern.type === 'RestElement') return findPatternPath(pattern.argument, target, keys)
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) {
      if (element === null) continue
      const found = findPatternPath(element, target, keys)
      if (found !== null) return found
    }
    return null
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.type === 'Property') {
        const key = property.computed
          ? null
          : property.key.type === 'Identifier'
          ? property.key.name
          : property.key.type === 'Literal' && typeof property.key.value === 'string'
          ? property.key.value
          : null
        const found = findPatternPath(property.value, target, key === null ? keys : [...keys, key])
        if (found !== null) return found
      } else {
        const names: string[] = []
        collectNames(property.argument, names)
        if (names.includes(target)) return 'rest'
      }
    }
  }
  return null
}
