import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { posix } from 'node:path'
import { basenameOf, isTestFile } from './path.js'
import { isPropCallee } from './prop-call.js'
import {
  ACTUAL,
  EXPECTED,
  FIX,
  meta,
  TEST_DECLARED_SCHEMA_ACTUAL,
  TEST_DECLARED_SCHEMA_EXPECTED,
  TEST_DECLARED_SCHEMA_FIX,
  TEST_DECLARED_SCHEMA_NAME,
  TEST_PATH_SCHEMA_ACTUAL,
  TEST_PATH_SCHEMA_EXPECTED,
  TEST_PATH_SCHEMA_FIX,
  TEST_PATH_SCHEMA_NAME,
  VIOLATION_NAME,
} from './prop-fixture-schema-origin.config.js'
import { definitionOf, type GetScope, propOptionOf, unwrap } from './prop-options.js'

export type MessageIds = 'handRolledRecursiveFixture' | 'testDeclaredSchema' | 'testPathSchemaImport'

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly set: ReadonlyMap<string, { readonly defs: readonly { readonly type: string; readonly node: ESTree.Node }[] }>
}

type LocalKind =
  | { readonly kind: 'function' }
  | { readonly kind: 'import' }
  | { readonly kind: 'init'; readonly init: ESTree.Node }
  | { readonly kind: 'none' }

const MAX_WALK_DEPTH = 32

const isNode = (value: unknown): value is ESTree.Node => value !== null && typeof value === 'object' && 'type' in value

const isImportMetaVitest = (node: ESTree.Node): boolean =>
  node.type === 'MemberExpression' &&
  node.property.type === 'Identifier' &&
  node.property.name === 'vitest' &&
  node.object.type === 'MetaProperty' &&
  node.object.meta.name === 'import' &&
  node.object.property.name === 'meta'

/**
 * Broader than test-placement's condition-only guard: this walks the whole test-expression
 * subtree, so `if (runTests && import.meta.vitest)` is recognised here. Deliberate — plugins
 * do not share code (KTD8), and a test-scope walk that misses a guard silently disarms the rule.
 */
const mentionsImportMetaVitest = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(mentionsImportMetaVitest)
  if (!isNode(value)) return false
  if (isImportMetaVitest(value)) return true
  for (const [key, child] of Object.entries(value)) {
    if (key === 'parent') continue
    if (mentionsImportMetaVitest(child)) return true
  }
  return false
}

const isTestScope = (node: ESTree.Node, filename: string): boolean => {
  if (filename.endsWith('.test.ts')) return true
  for (let current: ESTree.Node | null = node; current !== null; current = current.parent) {
    if (current.type === 'IfStatement' && mentionsImportMetaVitest(current.test)) return true
  }
  return false
}

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'set' in value && 'upper' in value

const resolveLocal = (name: string, node: ESTree.Node, getScope: GetScope): LocalKind => {
  const scope = getScope(node)
  if (!isScopeLike(scope)) return { kind: 'none' }
  for (let current: ScopeLike | null = scope; current !== null; current = current.upper) {
    const variable = current.set.get(name)
    if (variable === undefined) continue
    for (const def of variable.defs) {
      if (def.type === 'ImportBinding') return { kind: 'import' }
      if (def.node.type === 'FunctionDeclaration') return { kind: 'function' }
      if (def.node.type !== 'VariableDeclarator') continue
      if (def.node.init === null) continue
      return { kind: 'init', init: def.node.init }
    }
    return { kind: 'none' }
  }
  return { kind: 'none' }
}

const isNamedBuilder = (name: string, node: ESTree.Node, getScope: GetScope): boolean => {
  const resolved = resolveLocal(name, node, getScope)
  if (resolved.kind === 'function' || resolved.kind === 'import') return true
  return (
    resolved.kind === 'init' &&
    (resolved.init.type === 'ArrowFunctionExpression' || resolved.init.type === 'FunctionExpression')
  )
}

/** The identifier thunk of a `Schema.suspend(...)` / `S.suspend(...)` binding, when the name resolves to one. */
const suspendThunkOf = (name: string, node: ESTree.Node, getScope: GetScope): ESTree.Node | undefined => {
  const resolved = resolveLocal(name, node, getScope)
  if (resolved.kind !== 'init') return undefined
  const { init } = resolved
  if (init.type !== 'CallExpression') return undefined
  const { callee } = init
  if (callee.type !== 'MemberExpression' || callee.computed) return undefined
  if (callee.property.type !== 'Identifier' || callee.property.name !== 'suspend') return undefined
  return init.arguments[0]
}

const mentionsIdentifier = (value: unknown, name: string, depth: number): boolean => {
  if (depth > MAX_WALK_DEPTH) return false
  if (Array.isArray(value)) return value.some((item) => mentionsIdentifier(item, name, depth + 1))
  if (!isNode(value)) return false
  if (value.type === 'Identifier') return value.name === name
  for (const [key, child] of Object.entries(value)) {
    if (key === 'parent') continue
    if (mentionsIdentifier(child, name, depth + 1)) return true
  }
  return false
}

const collectIdentifierNames = (value: unknown, out: string[], depth: number): void => {
  if (depth > MAX_WALK_DEPTH) return
  if (Array.isArray(value)) {
    for (const item of value) collectIdentifierNames(item, out, depth + 1)
    return
  }
  if (!isNode(value)) return
  if (value.type === 'Identifier') {
    out.push(value.name)
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'parent') continue
    collectIdentifierNames(child, out, depth + 1)
  }
}

/** The variable the union call is assigned to, when it has a plain-identifier binding. */
const bindingNameOf = (union: ESTree.CallExpression): string | undefined => {
  for (let current: ESTree.Node | null = union; current !== null; current = current.parent) {
    if (current.type === 'VariableDeclarator') return current.id.type === 'Identifier' ? current.id.name : undefined
  }
  return undefined
}

const unionMembersOf = (union: ESTree.CallExpression): ReadonlyArray<ESTree.Node> => {
  const first = union.arguments[0]
  if (first !== undefined && first.type === 'ArrayExpression') {
    return first.elements.filter((element) => element !== null)
  }
  return union.arguments
}

const memberNamesOf = (union: ESTree.CallExpression): ReadonlyArray<string> => {
  const names: string[] = []
  for (const member of unionMembersOf(union)) {
    if (member.type === 'Identifier') {
      names.push(member.name)
      continue
    }
    if (member.type === 'SpreadElement' && member.argument.type === 'Identifier') names.push(member.argument.name)
  }
  return names
}

const isRecursiveUnion = (union: ESTree.CallExpression, getScope: GetScope): boolean => {
  const binding = bindingNameOf(union)
  const reachesBinding = (name: string, seen: Set<string>): boolean => {
    if (seen.has(name)) return false
    seen.add(name)
    const thunk = suspendThunkOf(name, union, getScope)
    if (thunk === undefined) return false
    if (binding !== undefined && mentionsIdentifier(thunk, binding, 0)) return true
    const nestedNames: string[] = []
    collectIdentifierNames(thunk, nestedNames, 0)
    return nestedNames.some(
      (nested) => suspendThunkOf(nested, union, getScope) !== undefined && reachesBinding(nested, seen),
    )
  }
  return memberNamesOf(union).some((name) => reachesBinding(name, new Set()))
}

const annotateCallOf = (union: ESTree.CallExpression): ESTree.CallExpression | undefined => {
  const member = union.parent
  if (member === null || member.type !== 'MemberExpression') return undefined
  if (member.object !== union) return undefined
  if (member.property.type !== 'Identifier' || member.property.name !== 'annotate') return undefined
  const call = member.parent
  return call !== null && call.type === 'CallExpression' && call.callee === member ? call : undefined
}

const declaresGenerationIntent = (annotate: ESTree.CallExpression): boolean => {
  const options = annotate.arguments[0]
  if (options === undefined || options.type !== 'ObjectExpression') return false
  return options.properties.some(
    (property) =>
      property.type === 'Property' &&
      property.key.type === 'Identifier' &&
      (property.key.name === 'toCodecArbitrary' || property.key.name === 'recursionBudget'),
  )
}

/**
 * Sanctioned origins (a) and (b): the union is the body or argument of an inline function passed to a
 * named local builder or an imported helper, optionally through a `.annotate(...)` chain. An IIFE is
 * not sanctioned — its callee is the inline function itself, not a named binding — so it reports.
 */
const isNamedBuilderOrigin = (union: ESTree.CallExpression, getScope: GetScope): boolean => {
  let current: ESTree.Node = union
  for (let depth = 0; depth <= MAX_WALK_DEPTH; depth += 1) {
    const parent: ESTree.Node | null = current.parent
    if (parent === null) return false
    if (parent.type === 'ArrowFunctionExpression' || parent.type === 'FunctionExpression') {
      const call: ESTree.Node | null = parent.parent
      if (call === null || call.type !== 'CallExpression') return false
      if (call.callee.type !== 'Identifier') return false
      return isNamedBuilder(call.callee.name, call, getScope)
    }
    if (parent.type === 'CallExpression') {
      if (!parent.arguments.some((argument) => argument === current)) return false
      if (parent.callee.type !== 'Identifier') return false
      return isNamedBuilder(parent.callee.name, parent, getScope)
    }
    if (parent.type === 'MemberExpression' && parent.object === current) {
      const call: ESTree.Node | null = parent.parent
      if (call === null || call.type !== 'CallExpression' || call.callee !== parent) return false
      current = call
      continue
    }
    if (parent.type === 'VariableDeclarator' || parent.type === 'ReturnStatement' || parent.type === 'BlockStatement') {
      current = parent
      continue
    }
    return false
  }
  return false
}

const TEST_PATH_SEGMENTS: ReadonlySet<string> = new Set(['tests', '__tests__', '__fixtures__'])
const WORKFLOW_MODULE = /\.workflow(?:\.[cm]?[jt]sx?)?$/
const WORKFLOW_PROPERTY_FILE = /\.workflow\.property\.test\.[cm]?tsx?$/

const normalizedPath = (path: string): string => path.replace(/\\/g, '/')

/** A resolved path crosses `tests/`, `__tests__/`, `__fixtures__/`, `test/` outside src, or names a test file. */
const isTestPath = (filename: string, specifier: string): boolean => {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return false
  const resolved = specifier.startsWith('/')
    ? posix.normalize(normalizedPath(specifier))
    : posix.normalize(posix.join(posix.dirname(normalizedPath(filename)), normalizedPath(specifier)))
  const segments = resolved.split('/')
  const name = segments[segments.length - 1] ?? ''
  if (isTestFile(name)) return true
  let sawSrc = false
  for (const segment of segments.slice(0, -1)) {
    if (segment === 'src') {
      sawSrc = true
      continue
    }
    if (TEST_PATH_SEGMENTS.has(segment)) return true
    if (segment === 'test' && !sawSrc) return true
  }
  return false
}

const rootIdentifierOf = (node: ESTree.Node): ESTree.Node | undefined => {
  const current = unwrap(node)
  if (current.type === 'Identifier') return current
  if (current.type === 'MemberExpression') return rootIdentifierOf(current.object)
  return undefined
}

type DrawOrigin = 'package' | 'declared' | 'testPath'

const drawOriginOf = (element: ESTree.Node, getScope: GetScope, filename: string): DrawOrigin => {
  const node = unwrap(element)
  if (node.type !== 'Identifier' && node.type !== 'MemberExpression') return 'declared'
  const root = rootIdentifierOf(node)
  if (root === undefined) return 'declared'
  const definition = definitionOf(root, getScope)
  if (definition?.type !== 'ImportBinding') return 'declared'
  const declaration = definition.parent
  if (declaration?.type !== 'ImportDeclaration') return 'declared'
  return isTestPath(filename, declaration.source.value) ? 'testPath' : 'package'
}

const hasWorkflowSubject = (call: ESTree.CallExpression, getScope: GetScope): boolean => {
  const read = propOptionOf(call, 'subject', getScope)
  if (read._tag !== 'Found') return false
  const root = rootIdentifierOf(read.node)
  if (root === undefined) return false
  const definition = definitionOf(root, getScope)
  if (definition?.type !== 'ImportBinding') return false
  const declaration = definition.parent
  return declaration?.type === 'ImportDeclaration' && WORKFLOW_MODULE.test(declaration.source.value)
}

const reportDraw = (context: Context, element: ESTree.Node, origin: Exclude<DrawOrigin, 'package'>): void => {
  if (origin === 'testPath') {
    context.report({
      node: element,
      messageId: 'testPathSchemaImport',
      data: {
        name: TEST_PATH_SCHEMA_NAME,
        expected: TEST_PATH_SCHEMA_EXPECTED,
        actual: TEST_PATH_SCHEMA_ACTUAL,
        fix: TEST_PATH_SCHEMA_FIX,
      },
    })
    return
  }
  context.report({
    node: element,
    messageId: 'testDeclaredSchema',
    data: {
      name: TEST_DECLARED_SCHEMA_NAME,
      expected: TEST_DECLARED_SCHEMA_EXPECTED,
      actual: TEST_DECLARED_SCHEMA_ACTUAL,
      fix: TEST_DECLARED_SCHEMA_FIX,
    },
  })
}

const checkPropertyDraws = (
  call: ESTree.CallExpression,
  context: Context,
  getScope: GetScope,
  filename: string,
): void => {
  if (WORKFLOW_PROPERTY_FILE.test(basenameOf(filename)) || hasWorkflowSubject(call, getScope)) return
  const read = propOptionOf(call, 'of', getScope)
  if (read._tag !== 'Found') return
  const list = unwrap(read.node)
  if (list.type !== 'ArrayExpression') return
  for (const element of list.elements) {
    if (element === null || element.type === 'SpreadElement') continue
    const origin = drawOriginOf(element, getScope, filename)
    if (origin === 'package') continue
    reportDraw(context, element, origin)
  }
}

export const propFixtureSchemaOrigin = defineRule({
  meta,
  create(context: Context) {
    const getScope: GetScope = context.sourceCode.getScope
    const filename = context.filename
    const testFile = isTestFile(basenameOf(filename))

    return {
      CallExpression(node: ESTree.CallExpression) {
        if (testFile && isPropCallee(node.callee)) checkPropertyDraws(node, context, getScope, filename)

        const { callee } = node
        if (callee.type !== 'MemberExpression' || callee.computed) return
        if (callee.property.type !== 'Identifier' || callee.property.name !== 'Union') return
        if (callee.object.type !== 'Identifier') return
        if (!isTestScope(node, filename)) return
        if (!isRecursiveUnion(node, getScope)) return
        const annotate = annotateCallOf(node)
        if (annotate !== undefined && declaresGenerationIntent(annotate)) return
        if (isNamedBuilderOrigin(node, getScope)) return
        context.report({
          node,
          messageId: 'handRolledRecursiveFixture',
          data: { name: VIOLATION_NAME, expected: EXPECTED, actual: ACTUAL, fix: FIX },
        })
      },
    }
  },
})
