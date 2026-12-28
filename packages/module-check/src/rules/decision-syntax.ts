import type { ArrowFunctionExpression, Expression, Function as OxcFunction, Node } from 'oxc-parser'
import { memberNameOf, propertyKeyNameOf, unwrapExpression } from '../ast.js'
import type { Origin } from '../origin.js'

export const EFFECT_MACHINE = '@systemfsoftware/effect-machine'
export const EFFECT = 'effect'
export const TEST_FILE_PATTERN = /\.(?:test|spec)\.(?:ts|tsx|mts|cts)$/

/** A folder that holds only test code, in a path relative to its package. */
export const TEST_FOLDER_PATTERN = /(?:^|\/)(?:__tests__|__fixtures__|tests?)\//

export const BOUNDARY_CONSTRUCTOR_MEMBERS: ReadonlySet<string> = new Set([
  'make',
  'layer',
  'pgTable',
  'pgTableCreator',
  'mysqlTable',
  'mysqlTableCreator',
  'sqliteTable',
  'sqliteTableCreator',
  'singlestoreTable',
  'singlestoreTableCreator',
  'gelTable',
  'gelTableCreator',
])

export const DECISION_MAKE_PATHS: readonly (readonly string[])[] = [['Workflow', 'make'], ['make']]
export const DECIDE_FN_PATHS: readonly (readonly string[])[] = [['Workflow', 'decide'], ['decide']]
const MACHINE_WORK_PATHS: readonly (readonly string[])[] = [['Machine', 'work']]
const EFFECT_FN_PATHS: readonly (readonly string[])[] = [['Effect', 'fn'], ['fn']]
const EFFECT_FROM_RESULT_PATHS: readonly (readonly string[])[] = [['Effect', 'fromResult'], ['fromResult']]

const EXPRESSION_TYPES: ReadonlySet<string> = new Set([
  'Literal',
  'TemplateLiteral',
  'Identifier',
  'Super',
  'ArrayExpression',
  'ArrowFunctionExpression',
  'AssignmentExpression',
  'AwaitExpression',
  'BinaryExpression',
  'CallExpression',
  'ChainExpression',
  'ClassExpression',
  'ConditionalExpression',
  'FunctionExpression',
  'ImportExpression',
  'LogicalExpression',
  'NewExpression',
  'ObjectExpression',
  'ParenthesizedExpression',
  'SequenceExpression',
  'TaggedTemplateExpression',
  'ThisExpression',
  'UnaryExpression',
  'UpdateExpression',
  'YieldExpression',
  'MetaProperty',
  'JSXElement',
  'JSXFragment',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
  'TSInstantiationExpression',
  'V8IntrinsicExpression',
  'MemberExpression',
])

export const isExpressionNode = (node: Node): node is Expression => EXPRESSION_TYPES.has(node.type)

export const isFunctionNode = (node: Node): node is OxcFunction | ArrowFunctionExpression =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression' || node.type === 'TSDeclareFunction' ||
  node.type === 'TSEmptyBodyFunctionExpression'

export const originMatches = (
  origin: Origin,
  packageName: string,
  paths: readonly (readonly string[])[],
): boolean =>
  origin.kind === 'library' && origin.packageName === packageName &&
  paths.some((path) => path.length === origin.path.length && path.every((part, index) => part === origin.path[index]))

export const isDecideFnOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT_MACHINE, DECIDE_FN_PATHS)
export const isMachineWorkOrigin = (origin: Origin): boolean =>
  originMatches(origin, EFFECT_MACHINE, MACHINE_WORK_PATHS)
export const isEffectFnOrigin = (origin: Origin): boolean => originMatches(origin, EFFECT, EFFECT_FN_PATHS)
export const isEffectFromResultOrigin = (origin: Origin): boolean =>
  originMatches(origin, EFFECT, EFFECT_FROM_RESULT_PATHS)
export const isEffectMemberOrigin = (origin: Origin, name: string): boolean =>
  originMatches(origin, EFFECT, [[`Effect`, name], [name]])

export interface PatternEntry {
  readonly path: readonly string[]
  readonly node: Node
  readonly rest: boolean
}

export const patternEntriesOf = (pattern: Node, path: readonly string[] = []): readonly PatternEntry[] => {
  if (pattern.type === 'Identifier') return [{ path, node: pattern, rest: false }]
  if (pattern.type === 'AssignmentPattern') return patternEntriesOf(pattern.left, path)
  if (pattern.type === 'TSParameterProperty') return patternEntriesOf(pattern.parameter, path)
  if (pattern.type === 'RestElement') return [{ path, node: pattern, rest: true }]
  if (pattern.type === 'ObjectPattern') {
    const entries: PatternEntry[] = []
    for (const property of pattern.properties) {
      if (property.type === 'Property') {
        const key = propertyKeyNameOf(property.key, property.computed)
        entries.push(...patternEntriesOf(property.value, key === null ? path : [...path, key]))
      } else {
        entries.push(...patternEntriesOf(property.argument, path))
      }
    }
    return entries
  }
  if (pattern.type === 'ArrayPattern') {
    const entries: PatternEntry[] = []
    for (const element of pattern.elements) {
      if (element !== null) entries.push(...patternEntriesOf(element, path))
    }
    return entries
  }
  return []
}

export const samePath = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((part, index) => part === right[index])

export const opaqueDetail = (origin: Origin): string =>
  origin.kind === 'opaque'
    ? origin.detail
    : origin.kind === 'unresolved'
    ? `unresolved import ${origin.specifier} (${origin.detail})`
    : 'an unreadable hop'

export const isExternalUnresolved = (origin: Origin): boolean =>
  origin.kind === 'unresolved' && origin.detail.includes('is not a workspace package and is not installed')

export const calleeText = (callee: Expression): string => {
  const node = unwrapExpression(callee)
  if (node.type === 'Identifier') return node.name
  if (node.type === 'MemberExpression') {
    const member = memberNameOf(node)
    if (member === null) return '[...]'
    const object = unwrapExpression(node.object)
    if (object.type === 'Identifier') return `${object.name}.${member}`
    return member
  }
  return 'call'
}

export const argumentText = (expression: Expression): string => {
  const node = unwrapExpression(expression)
  if (node.type === 'Identifier') return `\`${node.name}\``
  if (node.type === 'MemberExpression') {
    const member = memberNameOf(node)
    if (member === null) return 'this member expression'
    const object = unwrapExpression(node.object)
    if (object.type === 'Identifier') return `\`${object.name}.${member}\``
  }
  return 'this argument'
}

export const directHopFix =
  'import the decision directly from the module that defines it, with no missing export, re-export cycle or computed member access'

export const TEST_CODE_FIX =
  'test the decision with a property that names it, `it.prop(name, { of: [Command], subject: decision }, (decide, [command]) => ...)`, or run the operation that uses it'

export const allowedShapesFix = (name: string): string =>
  `write \`yield* Workflow.decide(${name}, command)\` directly in the generator body of a named \`Effect.fn('<name>')\`, or pass \`decide: { workflow: ${name}, command }\` in \`Machine.work\``
