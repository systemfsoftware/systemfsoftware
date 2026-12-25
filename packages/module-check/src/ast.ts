import { readFileSync } from 'node:fs'
import type {
  Comment,
  Expression,
  MemberExpression,
  ModuleExportName,
  Node,
  OxcError,
  Program,
  PropertyKey,
} from 'oxc-parser'
import { parseSync, visitorKeys } from 'oxc-parser'

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isNode = (value: unknown): value is Node =>
  isRecord(value) && typeof value['type'] === 'string' && typeof value['start'] === 'number' &&
  typeof value['end'] === 'number'

export const childNodesOf = (node: Node): readonly Node[] => {
  const keys = visitorKeys[node.type]
  if (keys === undefined) return []
  const children: Node[] = []
  for (const key of keys) {
    const value: unknown = Reflect.get(node, key)
    if (isNode(value)) children.push(value)
    else if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) children.push(item)
    }
  }
  return children
}

/**
 * Pre-order walk. A visitor that returns `false` stops descent into that node's children.
 */
export const walk = (node: Node, visit: (node: Node) => boolean | void): void => {
  if (visit(node) === false) return
  for (const child of childNodesOf(node)) walk(child, visit)
}

export const unwrapExpression = (expression: Expression): Expression => {
  let current = expression
  for (;;) {
    if (current.type === 'AwaitExpression') {
      current = current.argument
      continue
    }
    if (
      current.type === 'ParenthesizedExpression' || current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' || current.type === 'TSNonNullExpression' ||
      current.type === 'TSTypeAssertion' || current.type === 'TSInstantiationExpression' ||
      current.type === 'ChainExpression'
    ) {
      current = current.expression
      continue
    }
    if (current.type === 'SequenceExpression') {
      const last = current.expressions[current.expressions.length - 1]
      if (last === undefined) return current
      current = last
      continue
    }
    return current
  }
}

export const isStringLiteral = (node: Node): node is Node & { readonly value: string } =>
  node.type === 'Literal' && typeof Reflect.get(node, 'value') === 'string'

/**
 * The statically known string an expression denotes: a string literal, a template with no
 * substitutions, a `+` concatenation of two such, or `Symbol.for('name')`. Anything else is `null`.
 */
export const staticStringValue = (node: Node | null | undefined, depth = 0): string | null => {
  if (node === null || node === undefined || depth > 32) return null
  if (node.type === 'Literal') {
    const value: unknown = Reflect.get(node, 'value')
    return typeof value === 'string' ? value : null
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const left = staticStringValue(node.left, depth + 1)
    if (left === null) return null
    const right = staticStringValue(node.right, depth + 1)
    return right === null ? null : left + right
  }
  if (node.type === 'CallExpression' && node.arguments.length === 1) {
    const argument = node.arguments[0]
    if (argument !== undefined && argument.type === 'Literal' && typeof argument.value === 'string') {
      const { callee } = node
      if (
        callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' &&
        callee.object.name === 'Symbol' && callee.property.type === 'Identifier' && callee.property.name === 'for'
      ) {
        return argument.value
      }
    }
  }
  return null
}

export const memberNameOf = (member: MemberExpression): string | null => {
  if (member.computed) return staticStringValue(member.property)
  return member.property.type === 'Identifier' ? member.property.name : null
}

export const exportNameOf = (name: ModuleExportName): string =>
  name.type === 'Identifier' ? name.name : String(name.value)

export const propertyKeyNameOf = (key: PropertyKey, computed: boolean): string | null => {
  if (computed) return staticStringValue(key)
  if (key.type === 'Identifier') return key.name
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return null
}

export type ParsedSource =
  | {
    readonly ok: true
    readonly text: string
    readonly program: Program
    readonly comments: readonly Comment[]
    readonly errors: readonly OxcError[]
  }
  | { readonly ok: false; readonly message: string }

export const parseSourceFile = (file: string): ParsedSource => {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    return { ok: false, message: `cannot read ${file}: ${error instanceof Error ? error.message : String(error)}` }
  }
  try {
    const parsed = parseSync(file, text)
    return { ok: true, text, program: parsed.program, comments: parsed.comments, errors: parsed.errors }
  } catch (error) {
    return { ok: false, message: `cannot parse ${file}: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export const firstErrorPosition = (errors: readonly OxcError[]): number | null => {
  const first = errors[0]
  const label = first?.labels[0]
  return label === undefined ? null : label.start
}
