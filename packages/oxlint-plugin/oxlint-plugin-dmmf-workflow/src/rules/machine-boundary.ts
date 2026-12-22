import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isPackageOfEnclosingWorkspace } from '@systemfsoftware/oxlint-import-origin/workspace'
import { collectMakeBoundaries } from '@systemfsoftware/oxlint-make-boundary'
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { makeModuleGraph, type ModuleGraph, type ReadModule } from './machine-boundary-graph.js'

const meta = {
  type: 'problem',
  docs: {
    description: 'Controlled machine and Workflow boundaries enforced through resolved import and call edges.',
  },
  schema: [],
  messages: {
    fusedRead:
      'Machine.read callbacks gather facts only; decoding, deciding or constructing transitions belongs to the declared Schema and pure decision.',
    directRun: 'An enrolled controlled program must execute through Machine.runMain rather than Effect execution.',
    unresolvedImport: 'An enrolled controlled program may not contain an unresolved dynamic import.',
    transitiveIo: 'A decision reaches ambient I/O through a local or imported helper: {{detail}}.',
    decisionImport:
      'A Workflow.make module imports only Effect, the Workflow/Machine contracts, relative decision helpers, workspace schemas or type-only packages; drivers and foreign runtime packages stay outside.',
  },
} as const

type Node = ESTree.Node
type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression
type Imports = ReadonlyMap<string, { readonly source: string; readonly imported: string }>

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof Reflect.get(value, 'type') === 'string'

const walk = (value: unknown, visit: (node: Node) => void, seen = new Set<object>()): void => {
  if (Array.isArray(value)) {
    for (const entry of value) walk(entry, visit, seen)
    return
  }
  if (!isNode(value) || seen.has(value)) return
  seen.add(value)
  visit(value)
  for (const [key, child] of Object.entries(value)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue
    if (Array.isArray(child)) walk(child, visit, seen)
    else if (typeof child === 'object' && child !== null) walk(child, visit, seen)
  }
}

const isTest = (cwd: string, filename: string): boolean => {
  const local = relative(cwd, filename)
  const subject = local.startsWith('..') ? filename.split(/[\\/]/).pop() ?? filename : local
  return /(?:^|[\\/])(?:__tests__|tests?|test-types)[\\/]/.test(subject) || /\.(?:test|tst)\.ts$/.test(subject)
}

const isRelative = (source: string): boolean => source.startsWith('./') || source.startsWith('../')
const isTraceableSource = (source: string): boolean =>
  isRelative(source) || (source.startsWith('@systemfsoftware/') && !isMachineSource(source))
const isMachineSource = (source: string): boolean =>
  source === '@systemfsoftware/effect-machine' || source.startsWith('@systemfsoftware/effect-machine/')
const isEffectSource = (source: string): boolean => source === 'effect' || source === 'effect/Effect'
const isOpenDecisionSource = (source: string, filename: string): boolean =>
  isRelative(source) || isEffectSource(source) || source.startsWith('effect/') ||
  source === '@systemfsoftware/effect-cell-types' || isMachineSource(source) ||
  isPackageOfEnclosingWorkspace(source, filename)

const isFunctionNode = (node: Node): node is FunctionNode =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression'

const localFunctions = (program: ESTree.Program): Map<string, FunctionNode> => {
  const functions = new Map<string, FunctionNode>()
  walk(program, (node) => {
    if (node.type === 'FunctionDeclaration' && node.id?.type === 'Identifier') functions.set(node.id.name, node)
    if (
      node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init !== null &&
      (node.init.type === 'ArrowFunctionExpression' || node.init.type === 'FunctionExpression')
    ) functions.set(node.id.name, node.init)
  })
  return functions
}

const importsOf = (program: ESTree.Program): Imports => {
  const imports = new Map<string, { source: string; imported: string }>()
  for (const node of program.body) {
    if (node.type !== 'ImportDeclaration') continue
    for (const specifier of node.specifiers) {
      if (specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier') {
        imports.set(specifier.local.name, { source: node.source.value, imported: specifier.imported.name })
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        imports.set(specifier.local.name, { source: node.source.value, imported: '*' })
      } else if (specifier.type === 'ImportDefaultSpecifier') {
        imports.set(specifier.local.name, { source: node.source.value, imported: 'default' })
      }
    }
  }
  return imports
}

const propertyKey = (property: ESTree.ObjectExpression['properties'][number]): string | undefined => {
  if (property.type !== 'Property' || property.computed) return undefined
  if (property.key.type === 'Identifier') return property.key.name
  return property.key.type === 'Literal' && typeof property.key.value === 'string' ? property.key.value : undefined
}

const runOf = (node: ESTree.CallExpression): ESTree.Node | undefined => {
  const options = node.arguments[0]
  if (options === undefined || options.type !== 'ObjectExpression') return undefined
  for (const property of options.properties) {
    if (property.type === 'Property' && propertyKey(property) === 'run') return property.value
  }
  return undefined
}

const memberCall = (
  node: ESTree.CallExpression,
): { readonly object: string; readonly member: string } | undefined => {
  const callee = node.callee
  if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return undefined
  if (callee.object.type !== 'Identifier') return undefined
  return { object: callee.object.name, member: callee.property.name }
}

const FUSED_MEMBERS = new Set(['decide', 'parse', 'stringify'])
const fusedCall = (node: ESTree.CallExpression): boolean => {
  const member = memberCall(node)
  return member !== undefined &&
    (FUSED_MEMBERS.has(member.member) || member.member.startsWith('decode') ||
      (member.member === 'to' && member.object === 'Transition'))
}

const reportsFusedRead = (
  node: FunctionNode,
  functions: ReadonlyMap<string, FunctionNode>,
  imports: Imports,
  graph: ModuleGraph,
  filename: string,
  seen = new Set<Node>(),
): boolean => {
  if (seen.has(node) || node.body === null) return false
  seen.add(node)
  let found = false
  walk(node.body, (inner) => {
    if (found || inner.type !== 'CallExpression') return
    if (fusedCall(inner)) {
      found = true
      return
    }
    const member = memberCall(inner)
    const callee = inner.callee
    const root = callee.type === 'Identifier' ? callee.name : member?.object
    if (root === undefined) return
    const local = functions.get(root)
    if (local !== undefined && reportsFusedRead(local, functions, imports, graph, filename, seen)) {
      found = true
      return
    }
    const imported = imports.get(root)
    if (imported !== undefined && isRelative(imported.source)) {
      const name = member?.member ?? (imported.imported === '*' ? root : imported.imported)
      found = graph.importedFusedRead(filename, imported.source, name)
    }
  })
  return found
}

const IO_NAMES = new Set([
  'fetch',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'require',
  'XMLHttpRequest',
  'WebSocket',
])
const IO_OBJECTS = new Set(['process', 'console', 'crypto', 'Deno', 'Bun'])

const ambientIoCall = (node: Node): string | undefined => {
  if (node.type === 'ImportExpression') return 'dynamic import()'
  if (node.type === 'NewExpression' && node.callee.type === 'Identifier' && node.callee.name === 'Date') {
    return 'new Date'
  }
  if (node.type !== 'CallExpression') return undefined
  if (node.callee.type === 'Identifier' && IO_NAMES.has(node.callee.name)) return node.callee.name
  const member = memberCall(node)
  if (member === undefined) return undefined
  if (IO_OBJECTS.has(member.object)) return `${member.object}.${member.member}`
  if (member.object === 'Date' && member.member === 'now') return 'Date.now'
  if (member.object === 'Math' && member.member === 'random') return 'Math.random'
  if (member.object === 'performance' && member.member === 'now') return 'performance.now'
  return undefined
}

const decisionIo = (
  node: FunctionNode,
  functions: ReadonlyMap<string, FunctionNode>,
  imports: Imports,
  graph: ModuleGraph,
  filename: string,
  sourceCode: Context['sourceCode'],
  seen = new Set<Node>(),
): string | undefined => {
  if (seen.has(node) || node.body === null) return undefined
  seen.add(node)
  let found: string | undefined
  walk(node.body, (inner) => {
    if (found !== undefined) return
    const direct = ambientIoCall(inner)
    if (direct !== undefined) {
      found = direct
      return
    }
    if (inner.type !== 'CallExpression') return
    const member = memberCall(inner)
    const root = inner.callee.type === 'Identifier' ? inner.callee.name : member?.object
    if (root === undefined) return
    const local = functions.get(root)
    if (local !== undefined) {
      found = decisionIo(local, functions, imports, graph, filename, sourceCode, seen)
      if (found !== undefined) return
    }
    const imported = imports.get(root)
    if (imported !== undefined && isRelative(imported.source)) {
      const name = member?.member ?? (imported.imported === '*' ? root : imported.imported)
      found = graph.importedIo(filename, imported.source, name)
    }
  })
  return found === undefined ? undefined : `${sourceCode.getText(node)} reaches ${found}`
}

const readNodeModule: ReadModule = (filename) => {
  try {
    return readFileSync(filename, 'utf8')
  } catch {
    return undefined
  }
}

export const makeMachineCallbackBoundary = (readModule: ReadModule) =>
  defineRule({
    meta,
    create(context: Context) {
      if (isTest(context.cwd, context.filename)) return {}
      const graph = makeModuleGraph(readModule)
      let machineNames = new Set<string>()
      let effectNames = new Set<string>()
      let runnerNames = new Set<string>()
      let controlsMachine = false
      return {
        Program(program: ESTree.Program) {
          machineNames = new Set<string>()
          effectNames = new Set<string>()
          runnerNames = new Set<string>()
          controlsMachine = false
          for (const node of program.body) {
            if (node.type !== 'ImportDeclaration') continue
            const source = node.source.value
            if (node.importKind !== 'type' && isMachineSource(source)) {
              controlsMachine = true
              for (const specifier of node.specifiers) {
                if (
                  specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' &&
                  specifier.imported.name === 'Machine'
                ) machineNames.add(specifier.local.name)
                if (specifier.type === 'ImportNamespaceSpecifier') machineNames.add(specifier.local.name)
              }
            } else if (node.importKind !== 'type' && isTraceableSource(source)) {
              if (graph.controlsMachine(context.filename, source)) controlsMachine = true
              if (graph.unresolvedDynamicImport(context.filename, source)) {
                context.report({ node, messageId: 'unresolvedImport', data: {} })
              }
            }
            if (isEffectSource(source)) {
              for (const specifier of node.specifiers) {
                if (specifier.type === 'ImportNamespaceSpecifier') effectNames.add(specifier.local.name)
                if (
                  specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' &&
                  specifier.imported.name === 'Effect'
                ) effectNames.add(specifier.local.name)
                if (
                  specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' &&
                  ['runPromise', 'runSync', 'runFork'].includes(specifier.imported.name)
                ) runnerNames.add(specifier.local.name)
              }
            }
          }
          walk(program, (node) => {
            if (node.type !== 'ImportExpression') return
            const source = node.source.type === 'Literal' && typeof node.source.value === 'string'
              ? node.source.value
              : undefined
            if (source === undefined) {
              if (controlsMachine) context.report({ node, messageId: 'unresolvedImport', data: {} })
              return
            }
            if (!isTraceableSource(source)) return
            if (graph.controlsMachine(context.filename, source)) controlsMachine = true
            if (graph.unresolvedDynamicImport(context.filename, source)) {
              context.report({ node, messageId: 'unresolvedImport', data: {} })
            }
          })
        },
        CallExpression(node: ESTree.CallExpression) {
          const member = memberCall(node)
          if (
            member !== undefined && member.member === 'read' && machineNames.has(member.object)
          ) {
            const run = runOf(node)
            if (run === undefined) return
            const functions = localFunctions(context.sourceCode.ast)
            const imports = importsOf(context.sourceCode.ast)
            const callback = isFunctionNode(run)
              ? run
              : run.type === 'Identifier'
              ? functions.get(run.name)
              : undefined
            if (
              (callback !== undefined &&
                reportsFusedRead(callback, functions, imports, graph, context.filename)) ||
              (!isFunctionNode(run) && run.type === 'Identifier' && callback === undefined &&
                (() => {
                  const imported = imports.get(run.name)
                  return imported !== undefined && isRelative(imported.source) &&
                    graph.importedFusedRead(context.filename, imported.source, imported.imported)
                })())
            ) context.report({ node: run, messageId: 'fusedRead', data: {} })
            return
          }
          if (!controlsMachine) return
          const directRunner = node.callee.type === 'Identifier' && runnerNames.has(node.callee.name)
          const memberRunner = member !== undefined && effectNames.has(member.object) &&
            ['runPromise', 'runSync', 'runFork'].includes(member.member)
          if (directRunner || memberRunner) context.report({ node, messageId: 'directRun', data: {} })
        },
      }
    },
  })

export const makeWorkflowTransitivePurity = (readModule: ReadModule) =>
  defineRule({
    meta,
    create(context: Context) {
      if (isTest(context.cwd, context.filename)) return {}
      const graph = makeModuleGraph(readModule)
      return {
        Program() {
          const functions = localFunctions(context.sourceCode.ast)
          const imports = importsOf(context.sourceCode.ast)
          const boundaries = collectMakeBoundaries(context)
          if (boundaries.length > 0) {
            for (const statement of context.sourceCode.ast.body) {
              if (
                statement.type === 'ImportDeclaration' && statement.importKind !== 'type' &&
                !isOpenDecisionSource(statement.source.value, context.filename)
              ) {
                context.report({ node: statement, messageId: 'decisionImport', data: {} })
              }
            }
          }
          for (const boundary of boundaries) {
            if (boundary.resolvedBody === null) continue
            const detail = decisionIo(
              boundary.resolvedBody,
              functions,
              imports,
              graph,
              context.filename,
              context.sourceCode,
            )
            if (detail !== undefined) {
              context.report({ node: boundary.resolvedBody, messageId: 'transitiveIo', data: { detail } })
            }
          }
        },
      }
    },
  })

export const machineCallbackBoundary = makeMachineCallbackBoundary(readNodeModule)
export const workflowTransitivePurity = makeWorkflowTransitivePurity(readNodeModule)
