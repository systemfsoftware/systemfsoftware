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
    vendoredImport: 'Importing the vendored XState runtime outside the private bridge is forbidden.',
    vendoredReExport: 'The private vendor bridge must not re-export vendored runtime bindings.',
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

const isBridge = (filename: string): boolean =>
  /[\\/]packages[\\/]effect-machine[\\/]src[\\/]internal[\\/]vendor-bridge\.ts$/.test(filename)

const VENDORED = /(?:^xstate(?:\/|$)|^@xstate\/|repos[\\/]xstate(?:[\\/]|$))/

const isVendoredSource = (source: string): boolean =>
  VENDORED.test(source) || /(?:^|[\\/])repos[\\/]xstate(?:[\\/]|$)/.test(source)

const isRelative = (source: string): boolean => source.startsWith('./') || source.startsWith('../')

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

export const vendoredRuntimeBoundary = defineRule({
  meta,
  create(context: Context) {
    if (isTest(context.filename)) return {}
    const bridge = isBridge(context.filename)
    return {
      Program() {
        const text = context.sourceCode.getText()
        if (!bridge && /\/\/\/\s*<reference\s+(?:path|types)\s*=\s*['"][^'"]*(?:xstate|repos)[^'"]*['"]/.test(text)) {
          context.report({ node: context.sourceCode.ast, messageId: 'vendoredImport', data: {} })
        }
        for (const comment of context.sourceCode.getAllComments()) {
          if (/\b(?:xstate|repos\/xstate)\b/.test(comment.value) && /@ts-|\/\/\/\s*<reference/.test(comment.value)) {
            if (!bridge) context.report({ node: context.sourceCode.ast, messageId: 'vendoredImport', data: {} })
          }
        }
      },
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (isVendoredSource(node.source.value)) {
          if (!bridge) context.report({ node, messageId: 'vendoredImport', data: {} })
        }
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        if (bridge && node.source !== null && isVendoredSource(node.source.value)) {
          context.report({ node, messageId: 'vendoredReExport', data: {} })
        }
        if (!bridge && node.source !== null && isVendoredSource(node.source.value)) {
          context.report({ node, messageId: 'vendoredImport', data: {} })
        }
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        if (isVendoredSource(node.source.value)) {
          context.report({ node, messageId: bridge ? 'vendoredReExport' : 'vendoredImport', data: {} })
        }
      },
      ImportExpression(node: ESTree.ImportExpression) {
        const source = node.source
        if (
          source.type === 'Literal' && typeof source.value === 'string' && isVendoredSource(source.value) && !bridge
        ) {
          context.report({ node, messageId: 'vendoredImport', data: {} })
        }
      },
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee
        if (callee.type === 'Identifier' && (callee.name === 'require' || callee.name === 'createRequire')) {
          const first = node.arguments[0]
          if (
            first !== undefined && first.type === 'Literal' && typeof first.value === 'string' &&
            isVendoredSource(first.value) && !bridge
          ) {
            context.report({ node, messageId: 'vendoredImport', data: {} })
          }
        }
        if (callee.type === 'Identifier' && callee.name === 'require') return
        if (
          callee.type === 'MemberExpression' && callee.object.type === 'Identifier' &&
          callee.object.name === 'require' && callee.property.type === 'Identifier' &&
          callee.property.name === 'resolve'
        ) {
          const first = node.arguments[0]
          if (
            first !== undefined && first.type === 'Literal' && typeof first.value === 'string' &&
            isVendoredSource(first.value) && !bridge
          ) {
            context.report({ node, messageId: 'vendoredImport', data: {} })
          }
        }
      },
    }
  },
})

export const machineCallbackBoundary = defineRule({
  meta,
  create(context: Context) {
    if (isTest(context.filename)) return {}
    let machineNames = new Set<string>()
    return {
      Program() {
        machineNames = new Set<string>()
      },
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (!node.source.value.includes('effect-machine')) return
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' &&
            specifier.imported.name === 'Machine'
          ) {
            machineNames.add(specifier.local.name)
          }
        }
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
          if (run.type !== 'ArrowFunctionExpression' && run.type !== 'FunctionExpression') return
          walk(run.body, (inner) => {
            if (inner.type !== 'CallExpression') return
            const innerCallee = inner.callee
            if (
              innerCallee.type === 'MemberExpression' && !innerCallee.computed &&
              innerCallee.property.type === 'Identifier'
            ) {
              const member = innerCallee.property.name
              if (
                member === 'decide' || member === 'parse' || member === 'stringify' || member === 'to' ||
                member.startsWith('decode')
              ) {
                const objectName = innerCallee.object.type === 'Identifier' ? innerCallee.object.name : ''
                if (member === 'to' && objectName !== 'Transition') return
                if (
                  member === 'decide' || member.startsWith('decode') || member === 'parse' || member === 'stringify' ||
                  objectName === 'Transition'
                ) {
                  context.report({ node: inner, messageId: 'fusedRead', data: {} })
                }
              }
            }
          })
        }
        if (
          callee.property.name === 'runPromise' || callee.property.name === 'runSync' ||
          callee.property.name === 'runFork'
        ) {
          if (machineNames.size > 0) context.report({ node, messageId: 'directRun', data: {} })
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
      },
    }
  },
})
