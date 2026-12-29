import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { ENTRY_CLASS, ENTRY_MODULE, meta, Options } from './worker-entry-has-handler.config.js'

export type MessageIds = 'workerEntryWithoutHandler' | 'configurationError'

type ClassNode = ESTree.Class

const EVENT_HANDLERS: ReadonlySet<string> = new Set([
  'fetch',
  'queue',
  'scheduled',
  'email',
  'connect',
  'tail',
  'tailStream',
  'test',
  'trace',
])

const importedName = (specifier: ESTree.ImportSpecifier): string =>
  specifier.imported.type === 'Identifier' ? specifier.imported.name : String(specifier.imported.value)

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

const patternBody = (pattern: string): string =>
  pattern
    .replaceAll('\\', '/')
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment === '*' ? '[^/]+' : escapeRegExp(segment))
    .join('/')

const folderMatcher = (pattern: string): RegExp | null => {
  const body = patternBody(pattern)
  return body === '' ? null : new RegExp(`(?:^|/)${body}/.+\\.tsx?$`, 'u')
}

const fileMatcher = (pattern: string): RegExp | null => {
  const body = patternBody(pattern)
  return body === '' ? null : new RegExp(`(?:^|/)${body}$`, 'u')
}

const baseTextOf = (node: ClassNode): string => {
  const base = node.superClass
  if (base === null || base === undefined) return 'a base class'
  if (base.type === 'Identifier') return base.name
  if (
    base.type === 'MemberExpression' && !base.computed && base.object.type === 'Identifier' &&
    base.property.type === 'Identifier'
  ) {
    return `${base.object.name}.${base.property.name}`
  }
  return 'a base class'
}

const nameOfClass = (node: ClassNode, fallback: string): string =>
  node.id !== null && node.id !== undefined ? node.id.name : fallback

export const workerEntryHasHandler = defineRule({
  meta,
  create(context: Context) {
    const decoded = S.decodeUnknownOption(Options)(context.options[0] ?? {})
    const options = Option.getOrUndefined(decoded)
    const folderMatchers = (options?.folders ?? [])
      .map(folderMatcher)
      .filter((matcher): matcher is RegExp => matcher !== null)
    if (folderMatchers.length === 0) {
      return {
        Program(node: ESTree.Program) {
          context.report({ node, messageId: 'configurationError' })
        },
      }
    }

    const filename = context.filename.replaceAll('\\', '/')
    if (filename.endsWith('.d.ts')) return {}
    if (!folderMatchers.some((matcher) => matcher.test(filename))) return {}
    const allowedMatchers = (options?.allowedFiles ?? [])
      .map(fileMatcher)
      .filter((matcher): matcher is RegExp => matcher !== null)
    if (allowedMatchers.some((matcher) => matcher.test(filename))) return {}

    const entryNames = new Set<string>()
    const entryNamespaces = new Set<string>()
    const classesByName = new Map<string, ESTree.Node>()
    const defaultNames: Array<string> = []

    const extendsEntry = (node: ClassNode): boolean => {
      const base = node.superClass
      if (base === null || base === undefined) return false
      if (base.type === 'Identifier') return entryNames.has(base.name)
      return base.type === 'MemberExpression' && !base.computed && base.object.type === 'Identifier' &&
        entryNamespaces.has(base.object.name) && base.property.type === 'Identifier' &&
        base.property.name === ENTRY_CLASS
    }

    const declaresEventHandlerMethod = (node: ClassNode): boolean =>
      node.body.body.some((member) => {
        if (member.type !== 'MethodDefinition' || member.kind !== 'method') return false
        if (member.computed && member.key.type === 'Identifier') return true
        if (!member.computed && member.key.type === 'Identifier') return EVENT_HANDLERS.has(member.key.name)
        if (member.key.type === 'Literal' && typeof member.key.value === 'string') {
          return EVENT_HANDLERS.has(member.key.value)
        }
        if (member.key.type === 'TemplateLiteral' && member.key.expressions.length === 0) {
          const quasi = member.key.quasis[0]
          const name = quasi === undefined ? null : quasi.value.cooked ?? quasi.value.raw
          return name !== null && EVENT_HANDLERS.has(name)
        }
        return false
      })

    const reportWorkerEntryWithoutHandler = (node: ESTree.Node, cls: ClassNode, fallbackName: string): void => {
      context.report({
        node,
        messageId: 'workerEntryWithoutHandler',
        data: { name: nameOfClass(cls, fallbackName), base: baseTextOf(cls) },
      })
    }

    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (node.source.value !== ENTRY_MODULE || node.importKind === 'type') return
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportNamespaceSpecifier') entryNamespaces.add(specifier.local.name)
          else if (
            specifier.type === 'ImportSpecifier' && specifier.importKind !== 'type' &&
            importedName(specifier) === ENTRY_CLASS
          ) entryNames.add(specifier.local.name)
        }
      },
      ClassDeclaration(node: ESTree.Class) {
        if (node.id !== null && node.id !== undefined) classesByName.set(node.id.name, node)
      },
      VariableDeclarator(node: ESTree.VariableDeclarator) {
        if (node.id.type === 'Identifier' && node.init?.type === 'ClassExpression') {
          classesByName.set(node.id.name, node)
        }
      },
      ExportDefaultDeclaration(node: ESTree.ExportDefaultDeclaration) {
        const declaration = node.declaration
        if (declaration.type === 'ClassDeclaration' || declaration.type === 'ClassExpression') {
          if (extendsEntry(declaration) && !declaresEventHandlerMethod(declaration)) {
            reportWorkerEntryWithoutHandler(node, declaration, 'the default export')
          }
        } else if (declaration.type === 'Identifier') defaultNames.push(declaration.name)
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        for (const specifier of node.specifiers) {
          const exported = specifier.exported.type === 'Identifier' ? specifier.exported.name : specifier.exported.value
          if (exported === 'default' && specifier.local.type === 'Identifier') defaultNames.push(specifier.local.name)
        }
      },
      'Program:exit'() {
        for (const name of defaultNames) {
          const declared = classesByName.get(name)
          if (declared === undefined) continue
          const cls = declared.type === 'VariableDeclarator' ? declared.init : declared
          if (
            cls !== null && cls !== undefined && (cls.type === 'ClassDeclaration' || cls.type === 'ClassExpression') &&
            extendsEntry(cls) && !declaresEventHandlerMethod(cls)
          ) {
            const fallback = declared.type === 'VariableDeclarator' && declared.id.type === 'Identifier'
              ? declared.id.name
              : 'the default export'
            reportWorkerEntryWithoutHandler(declared, cls, fallback)
          }
        }
      },
    }
  },
})
