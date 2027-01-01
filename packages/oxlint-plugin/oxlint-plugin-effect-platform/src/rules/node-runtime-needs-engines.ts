import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isRecord } from '@systemfsoftware/oxlint-rule-options'
import { readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

import {
  BARE_NODE_BUILTIN,
  GLOBAL_OBJECT_NAMES,
  GLOBAL_READ_CALLEES,
  IMPORT_META_NODE_MEMBERS,
  isTestFilePath,
  meta,
  NODE_BUILTIN_PREFIX,
  NODE_GLOBAL_NAMES,
  parseEnginesRange,
  SUGGESTED_RANGE,
} from './node-runtime-needs-engines.config.js'

export type MessageIds = 'nodeRuntimeNeedsEngines' | 'malformedEngines'

type GetScope = (node: ESTree.Node) => unknown

type IdentifierNode = ESTree.Node & { readonly type: 'Identifier'; readonly name: string }

interface ScopeReference {
  readonly identifier: ESTree.Node
  readonly resolved: unknown
}

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly references: readonly ScopeReference[]
}

interface Manifest {
  readonly path: string
  readonly directory: string
  readonly private: boolean
  readonly enginesNode: string | null
}

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'references' in value && 'upper' in value

const isIdentifier = (node: ESTree.Node): node is IdentifierNode => node.type === 'Identifier'

const isGlobalObjectName = (node: ESTree.Node): string | null => {
  if (!isIdentifier(node)) return null
  return GLOBAL_OBJECT_NAMES.has(node.name) ? node.name : null
}

const scopeOf = (node: ESTree.Node, getScope: GetScope): ScopeLike | null => {
  const value: unknown = getScope(node)
  return isScopeLike(value) ? value : null
}

const findReference = (identifier: IdentifierNode, getScope: GetScope): ScopeReference | null => {
  for (let scope = scopeOf(identifier, getScope); scope !== null; scope = scope.upper) {
    const found = scope.references.find((reference) => reference.identifier === identifier)
    if (found !== undefined) return found
  }
  return null
}

const hasNoDeclaration = (variable: unknown): boolean =>
  typeof variable === 'object' && variable !== null && 'defs' in variable && Array.isArray(variable.defs) &&
  variable.defs.length === 0

/**
 * A reference names a global when the scope chain leaves it unresolved, or resolves it to a variable
 * no code declares: a built-in such as `globalThis` or a global the lint configuration adds. A
 * declared one is a local binding, a parameter, or an import; an identifier the scopes do not
 * record at all is a property name or a declaration, not a read.
 */
const isUnresolvedGlobal = (node: ESTree.Node, getScope: GetScope): boolean => {
  if (!isIdentifier(node)) return false
  const reference = findReference(node, getScope)
  return reference !== null && (reference.resolved === null || hasNoDeclaration(reference.resolved))
}

const staticKeyOf = (node: ESTree.Node): string | null => {
  if (node.type === 'Literal') return typeof node.value === 'string' ? node.value : null
  if (node.type !== 'TemplateLiteral' || node.expressions.length > 0) return null
  const first = node.quasis[0]
  if (first === undefined) return null
  const cooked = first.value.cooked
  return typeof cooked === 'string' ? cooked : null
}

const memberKeyOf = (member: ESTree.MemberExpression): string | null => {
  if (member.computed) return staticKeyOf(member.property)
  return isIdentifier(member.property) ? member.property.name : null
}

const memberPathOf = (node: ESTree.Node): readonly string[] | null => {
  if (isIdentifier(node)) return [node.name]
  if (node.type !== 'MemberExpression' || node.computed) return null
  if (!isIdentifier(node.property)) return null
  const object = memberPathOf(node.object)
  return object === null ? null : [...object, node.property.name]
}

const isImportMeta = (node: ESTree.Node): boolean =>
  node.type === 'MetaProperty' &&
  isIdentifier(node.meta) &&
  node.meta.name === 'import' &&
  isIdentifier(node.property) &&
  node.property.name === 'meta'

const isNodeBuiltinSpecifier = (specifier: string): boolean =>
  NODE_BUILTIN_PREFIX.test(specifier) || BARE_NODE_BUILTIN.test(specifier)

interface ManifestFields {
  readonly private: boolean
  readonly enginesNode: string | null
}

const manifestFieldsOf = (text: string): ManifestFields | null => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  const isPrivate = parsed['private']
  if (isPrivate !== undefined && typeof isPrivate !== 'boolean') return null
  const engines = parsed['engines']
  if (engines !== undefined && !isRecord(engines)) return null
  const node = isRecord(engines) ? engines['node'] : undefined
  if (node !== undefined && typeof node !== 'string') return null
  return {
    private: isPrivate === true,
    enginesNode: node === undefined || node.trim() === '' ? null : node,
  }
}

const readManifestFile = (manifestPath: string): Manifest | 'absent' => {
  let text: string
  try {
    text = readFileSync(manifestPath, 'utf8')
  } catch {
    return 'absent'
  }
  const fields = manifestFieldsOf(text)
  return {
    path: manifestPath,
    directory: dirname(manifestPath),
    private: fields?.private ?? false,
    enginesNode: fields?.enginesNode ?? null,
  }
}

const manifests = new Map<string, Manifest | null>()

const manifestOf = (filename: string): Manifest | null => {
  let directory = dirname(resolve(filename))
  for (;;) {
    const cached = manifests.get(directory)
    if (cached !== undefined) return cached
    const found = readManifestFile(join(directory, 'package.json'))
    if (found !== 'absent') {
      manifests.set(directory, found)
      return found
    }
    const parent = dirname(directory)
    if (parent === directory) return null
    directory = parent
  }
}

export const nodeRuntimeNeedsEngines = defineRule({
  meta,
  create(context: Context) {
    const manifest = manifestOf(context.filename)
    if (manifest === null) return {}
    // Judged inside the package: a checkout path that happens to cross a `tests/` directory never exempts a file.
    if (!manifest.private && isTestFilePath(relative(manifest.directory, resolve(context.filename)))) return {}
    if (manifest.enginesNode !== null && parseEnginesRange(manifest.enginesNode) !== null) return {}

    // Shown relative to where lint runs, so the message names the file the reader edits.
    const shownManifest = relative(context.cwd, manifest.path).replaceAll('\\', '/')

    const report = (node: ESTree.Node, api: string): void => {
      if (manifest.enginesNode !== null) {
        context.report({
          node,
          messageId: 'malformedEngines',
          data: { manifest: shownManifest, value: manifest.enginesNode, range: SUGGESTED_RANGE },
        })
        return
      }
      context.report({
        node,
        messageId: 'nodeRuntimeNeedsEngines',
        data: { api, manifest: shownManifest, range: SUGGESTED_RANGE },
      })
    }

    const getScope: GetScope = context.sourceCode.getScope

    const reportSpecifier = (node: ESTree.Node, specifier: string): void => {
      if (isNodeBuiltinSpecifier(specifier)) report(node, specifier)
    }

    const reportMember = (node: ESTree.MemberExpression, key: string): void => {
      const globalObject = isGlobalObjectName(node.object)
      if (globalObject === 'global') {
        if (isUnresolvedGlobal(node.object, getScope)) report(node, `global.${key}`)
        return
      }
      if (globalObject === 'globalThis' && isUnresolvedGlobal(node.object, getScope) && NODE_GLOBAL_NAMES.has(key)) {
        report(node, `globalThis.${key}`)
      }
    }

    return {
      Identifier(node: IdentifierNode) {
        if (!NODE_GLOBAL_NAMES.has(node.name)) return
        if (
          node.name === 'global' && node.parent !== null && node.parent.type === 'MemberExpression' &&
          node.parent.object === node
        ) {
          return
        }
        if (isUnresolvedGlobal(node, getScope)) report(node, node.name)
      },

      MemberExpression(node: ESTree.MemberExpression) {
        const key = memberKeyOf(node)
        if (key === null) {
          // A computed key on `global` still reads the Node global object.
          if (isGlobalObjectName(node.object) === 'global' && isUnresolvedGlobal(node.object, getScope)) {
            report(node, 'global[…]')
          }
          return
        }
        if (isImportMeta(node.object)) {
          if (IMPORT_META_NODE_MEMBERS.has(key)) report(node, `import.meta.${key}`)
          return
        }
        reportMember(node, key)
      },

      CallExpression(node: ESTree.CallExpression) {
        const calleePath = memberPathOf(node.callee)
        if (calleePath === null) return
        const callee = calleePath.join('.')
        if (!GLOBAL_READ_CALLEES.has(callee)) return
        const [globalObject, keyNode] = node.arguments
        if (globalObject === undefined || keyNode === undefined) return
        if (globalObject.type === 'SpreadElement' || keyNode.type === 'SpreadElement') return
        if (isGlobalObjectName(globalObject) === null) return
        if (!isUnresolvedGlobal(globalObject, getScope)) return
        const key = staticKeyOf(keyNode)
        if (key === null || !NODE_GLOBAL_NAMES.has(key)) return
        report(node, `${callee}(globalThis, '${key}')`)
      },

      VariableDeclarator(node: ESTree.VariableDeclarator) {
        if (node.id.type !== 'ObjectPattern') return
        const init = node.init
        if (init === null || isGlobalObjectName(init) === null) return
        if (!isUnresolvedGlobal(init, getScope)) return
        for (const property of node.id.properties) {
          if (property.type !== 'Property') continue
          const key = property.computed
            ? staticKeyOf(property.key)
            : isIdentifier(property.key)
            ? property.key.name
            : null
          if (key === null || !NODE_GLOBAL_NAMES.has(key)) continue
          report(property, `globalThis.${key}`)
        }
      },

      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (node.source.type === 'Literal' && typeof node.source.value === 'string') {
          reportSpecifier(node, node.source.value)
        }
      },

      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        if (node.source?.type === 'Literal' && typeof node.source.value === 'string') {
          reportSpecifier(node, node.source.value)
        }
      },

      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        if (node.source.type === 'Literal' && typeof node.source.value === 'string') {
          reportSpecifier(node, node.source.value)
        }
      },

      ImportExpression(node: ESTree.ImportExpression) {
        if (node.source.type === 'Literal' && typeof node.source.value === 'string') {
          reportSpecifier(node, node.source.value)
        }
      },
    }
  },
})
