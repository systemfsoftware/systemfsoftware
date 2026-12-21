import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { collectMakeBoundaries } from '@systemfsoftware/oxlint-make-boundary'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const meta = {
  type: 'problem',
  docs: {
    description:
      'Controlled machine and Workflow boundaries enforced structurally, without role-suffix or filename selection.',
  },
  schema: [],
  messages: {
    fusedRead:
      'Machine.read callbacks gather facts only; decoding, deciding or constructing transitions belongs to the declared Schema and pure decision.',
    directRun:
      'An enrolled controlled program must execute through Machine.runMain rather than Effect.runPromise/runSync/runFork.',
    transitiveIo: 'A decision reaches ambient I/O through a local helper: {{detail}}.',
  },
} as const

type Node = ESTree.Node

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

const isTest = (filename: string): boolean =>
  /(?:^|[\\/])(?:__tests__|tests?|test-types)[\\/]/.test(filename) || /\.(?:test|tst)\.ts$/.test(filename)

const isRelative = (source: string): boolean => source.startsWith('./') || source.startsWith('../')

const isMachineSource = (source: string): boolean =>
  source === '@systemfsoftware/effect-machine' || source.startsWith('@systemfsoftware/effect-machine/')

type FunctionNode = ESTree.Function | ESTree.ArrowFunctionExpression

const isFunctionNode = (node: ESTree.Node): node is FunctionNode =>
  node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression'

const localFunctions = (program: ESTree.Program): Map<string, FunctionNode> => {
  const functions = new Map<string, FunctionNode>()
  walk(program, (node) => {
    if (node.type === 'FunctionDeclaration' && node.id?.type === 'Identifier') {
      functions.set(node.id.name, node)
    }
    if (
      node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init !== null &&
      (node.init.type === 'ArrowFunctionExpression' || node.init.type === 'FunctionExpression')
    ) {
      functions.set(node.id.name, node.init)
    }
  })
  return functions
}

const fileDefinesMachine = (from: string, source: string, seen = new Set<string>()): boolean => {
  const file = resolveCandidate(from, source)
  if (file === null || seen.has(file)) return false
  seen.add(file)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return false
  }
  if (/\bMachine\s*\.\s*(?:define|finalize|wire)\b/.test(text)) return true
  for (const match of text.matchAll(/(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] ?? ''
    if (isRelative(specifier) && fileDefinesMachine(file, specifier, seen)) return true
  }
  return false
}

const FUSED_MEMBERS = new Set(['decide', 'parse', 'stringify'])

const reportsFusedRead = (
  node: FunctionNode,
  functions: Map<string, FunctionNode>,
  seen = new Set<ESTree.Node>(),
): boolean => {
  if (seen.has(node) || node.body === null) return false
  seen.add(node)
  let found = false
  walk(node.body, (inner) => {
    if (found) return
    if (inner.type !== 'CallExpression') return
    const innerCallee = inner.callee
    if (innerCallee.type === 'Identifier' && functions.has(innerCallee.name)) {
      const target = functions.get(innerCallee.name)
      if (target !== undefined && reportsFusedRead(target, functions, seen)) found = true
      return
    }
    if (
      innerCallee.type !== 'MemberExpression' || innerCallee.computed ||
      innerCallee.property.type !== 'Identifier'
    ) return
    const member = innerCallee.property.name
    const objectName = innerCallee.object.type === 'Identifier' ? innerCallee.object.name : ''
    if (
      FUSED_MEMBERS.has(member) || member.startsWith('decode') ||
      (member === 'to' && objectName === 'Transition')
    ) {
      found = true
    }
  })
  return found
}

const resolveCandidate = (from: string, source: string): string | null => {
  const base = resolve(dirname(from), source)
  const candidates = [
    base,
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.js$/, '.tsx'),
    `${base}.ts`,
    `${base}.tsx`,
  ]
  for (const candidate of candidates) {
    try {
      return readFileSync(candidate, 'utf8') === '' ? null : candidate
    } catch {
      continue
    }
  }
  return null
}

const IO_PATTERN =
  /(?:^|[^\w$.])(Date\s*\.\s*now|Date\s*\(|new\s+Date|Math\s*\.\s*random|performance\s*\.\s*now|process\s*\.|console\s*\.|setTimeout|setInterval|setImmediate|fetch\s*\(|crypto\s*\.|Deno\s*\.)/

const transitiveIo = (filename: string, source: string, seen = new Set<string>(), depth = 0): string | null => {
  if (depth > 8) return null
  const file = resolveCandidate(filename, source)
  if (file === null || seen.has(file)) return null
  seen.add(file)
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return null
  }
  const match = IO_PATTERN.exec(text)
  if (match !== null) return `${file} uses ${match[1]}`
  const imports = [...text.matchAll(/(?:import|export)[^'"]*from\s*['"]([^'"]+)['"]/g)].map((found) => found[1] ?? '')
  for (const specifier of imports) {
    if (!isRelative(specifier)) continue
    const nested = transitiveIo(file, specifier, seen, depth + 1)
    if (nested !== null) return nested
  }
  return null
}

export const machineCallbackBoundary = defineRule({
  meta,
  create(context: Context) {
    if (isTest(context.filename)) return {}
    let machineNames = new Set<string>()
    let controlsMachine = false
    return {
      Program(program: ESTree.Program) {
        machineNames = new Set<string>()
        controlsMachine = false
        for (const node of program.body) {
          if (node.type !== 'ImportDeclaration') continue
          if (isMachineSource(node.source.value)) {
            controlsMachine = true
            for (const specifier of node.specifiers) {
              if (
                specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' &&
                specifier.imported.name === 'Machine'
              ) machineNames.add(specifier.local.name)
              if (specifier.type === 'ImportNamespaceSpecifier') machineNames.add(specifier.local.name)
            }
          } else if (
            node.importKind !== 'type' && isRelative(node.source.value) &&
            fileDefinesMachine(context.filename, node.source.value)
          ) {
            controlsMachine = true
          }
        }
        if (!controlsMachine) return
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return
        if (
          callee.property.name === 'read' && callee.object.type === 'Identifier' && machineNames.has(callee.object.name)
        ) {
          const options = node.arguments[0]
          if (options === undefined || options.type !== 'ObjectExpression') return
          const runProperty = options.properties.find((property) =>
            property.type === 'Property' && !property.computed &&
            ((property.key.type === 'Identifier' && property.key.name === 'run') ||
              (property.key.type === 'Literal' && property.key.value === 'run'))
          )
          if (runProperty === undefined || runProperty.type !== 'Property') return
          const run = runProperty.value
          if (!isFunctionNode(run)) return
          const functions = localFunctions(context.sourceCode.ast)
          if (reportsFusedRead(run, functions)) {
            context.report({ node: run, messageId: 'fusedRead', data: {} })
          }
          return
        }
        if (
          callee.property.name === 'runPromise' || callee.property.name === 'runSync' ||
          callee.property.name === 'runFork'
        ) {
          if (controlsMachine) context.report({ node, messageId: 'directRun', data: {} })
        }
      },
    }
  },
})

export const workflowTransitivePurity = defineRule({
  meta,
  create(context: Context) {
    if (isTest(context.filename)) return {}
    return {
      Program() {
        if (collectMakeBoundaries(context).length === 0) return
        for (const node of context.sourceCode.ast.body) {
          if (node.type !== 'ImportDeclaration' || !isRelative(node.source.value)) continue
          const detail = transitiveIo(context.filename, node.source.value)
          if (detail !== null) {
            context.report({ node, messageId: 'transitiveIo', data: { detail } })
          }
        }
        for (const [name, fn] of localFunctions(context.sourceCode.ast)) {
          const match = IO_PATTERN.exec(context.sourceCode.getText(fn))
          if (match !== null) {
            context.report({
              node: fn,
              messageId: 'transitiveIo',
              data: { detail: `local helper ${name} uses ${match[1]}` },
            })
          }
        }
      },
    }
  },
})
