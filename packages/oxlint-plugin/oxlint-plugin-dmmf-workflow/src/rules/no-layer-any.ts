import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { ACTUAL, EXPECTED, FIX, meta } from './no-layer-any.config.js'
import { isTestFile } from './workflow-match-exhaustive.config.js'

export type MessageIds = 'layerAny'

interface ImportBinding {
  readonly source: string
  readonly importedName: string | null
}

interface TypeNameParts {
  readonly root: string
  readonly members: ReadonlyArray<string>
}

const isWalkable = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isNodeLike = (value: unknown): value is ESTree.Node => isWalkable(value) && typeof value['type'] === 'string'

const walkAll = (
  root: unknown,
  visitorKeys: Readonly<Record<string, readonly string[]>>,
  visit: (node: ESTree.Node) => void,
): void => {
  const step = (value: unknown): void => {
    if (!isNodeLike(value)) return
    visit(value)
    for (const key of visitorKeys[value.type] ?? []) {
      const child = isWalkable(value) ? value[key] : undefined
      if (Array.isArray(child)) {
        for (const entry of child) step(entry)
      } else {
        step(child)
      }
    }
  }
  step(root)
}

const collectImports = (context: Context): ReadonlyMap<string, ImportBinding> => {
  const imports = new Map<string, ImportBinding>()
  walkAll(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
    if (node.type !== 'ImportDeclaration') return
    const source = node.source.value
    if (typeof source !== 'string') return
    for (const specifier of node.specifiers) {
      if (specifier.type === 'ImportSpecifier') {
        const imported = specifier.imported
        const importedName = imported.type === 'Identifier'
          ? imported.name
          : imported.type === 'Literal' && typeof imported.value === 'string'
          ? imported.value
          : null
        imports.set(specifier.local.name, { source, importedName })
      } else if (specifier.type === 'ImportDefaultSpecifier') {
        imports.set(specifier.local.name, { source, importedName: 'default' })
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        imports.set(specifier.local.name, { source, importedName: null })
      }
    }
  })
  return imports
}

const typeNamePartsOf = (typeName: unknown): TypeNameParts | null => {
  if (!isNodeLike(typeName)) return null
  if (typeName.type === 'Identifier') return { root: typeName.name, members: [] }
  if (typeName.type !== 'TSQualifiedName') return null
  const left = typeNamePartsOf(typeName.left)
  if (left === null) return null
  const right = typeName.right
  if (right.type !== 'Identifier') return null
  return { root: left.root, members: [...left.members, right.name] }
}

const containsAny = (root: unknown, context: Context): boolean => {
  let found = false
  walkAll(root, context.sourceCode.visitorKeys, (node) => {
    if (node.type === 'TSAnyKeyword') found = true
  })
  return found
}

const typeArgumentsOf = (node: unknown, context: Context): boolean => {
  if (!isWalkable(node)) return false
  const typeArguments = node['typeArguments']
  if (!isWalkable(typeArguments)) return false
  const params = typeArguments['params']
  return Array.isArray(params) && params.some((param) => containsAny(param, context))
}

const layerRefusalOf = (
  node: ESTree.TSTypeReference,
  imports: ReadonlyMap<string, ImportBinding>,
  context: Context,
): string | null => {
  const parts = typeNamePartsOf(node.typeName)
  if (parts === null) return null
  const entry = imports.get(parts.root)
  if (entry === undefined) return null

  let rest: ReadonlyArray<string>
  if (entry.source === 'effect') {
    if (entry.importedName === null) {
      if (parts.members[0] !== 'Layer') return null
      rest = parts.members.slice(1)
    } else if (entry.importedName === 'Layer') {
      rest = parts.members
    } else {
      return null
    }
  } else if (entry.source === 'effect/Layer') {
    if (entry.importedName === null) {
      rest = parts.members
    } else {
      if (parts.members.length > 0) return null
      if (entry.importedName === 'Any') return 'Layer.Any'
      return entry.importedName === 'Layer' && typeArgumentsOf(node, context) ? 'Layer.Layer<any>' : null
    }
  } else {
    return null
  }

  if (rest.length !== 1) return null
  if (rest[0] === 'Any') return 'Layer.Any'
  if (rest[0] === 'Layer' && typeArgumentsOf(node, context)) return 'Layer.Layer<any>'
  return null
}

const importTypeRefusalOf = (node: ESTree.TSImportType, context: Context): string | null => {
  const source = node.source
  if (!isNodeLike(source) || source.type !== 'Literal' || typeof source.value !== 'string') return null
  const qualifier = node.qualifier
  if (qualifier === null || qualifier === undefined) return null
  const parts = typeNamePartsOf(qualifier)
  if (parts === null) return null
  const path = [parts.root, ...parts.members]
  const anyArgument = typeArgumentsOf(node, context)
  if (source.value === 'effect') {
    if (path[0] !== 'Layer') return null
    const rest = path.slice(1)
    if (rest.length === 1 && rest[0] === 'Any') return 'Layer.Any'
    if ((rest.length === 0 || (rest.length === 1 && rest[0] === 'Layer')) && anyArgument) {
      return 'Layer.Layer<any>'
    }
    return null
  }
  if (source.value === 'effect/Layer') {
    const rest = path[0] === 'Layer' ? path.slice(1) : path
    if (rest.length === 1 && rest[0] === 'Any') return 'Layer.Any'
    if ((rest.length === 0 || (rest.length === 1 && rest[0] === 'Layer')) && anyArgument) {
      return 'Layer.Layer<any>'
    }
    return null
  }
  return null
}

export const noLayerAny = defineRule({
  meta,
  create(context: Context) {
    if (isTestFile(context.filename)) return {}
    return {
      Program() {
        const imports = collectImports(context)
        const reported = new Set<ESTree.Node>()
        walkAll(context.sourceCode.ast, context.sourceCode.visitorKeys, (node) => {
          if (reported.has(node)) return
          const name = node.type === 'TSImportType'
            ? importTypeRefusalOf(node, context)
            : node.type === 'TSTypeReference'
            ? layerRefusalOf(node, imports, context)
            : null
          if (name === null) return
          reported.add(node)
          context.report({
            node,
            messageId: 'layerAny',
            data: { name, expected: EXPECTED, actual: ACTUAL, fix: FIX },
          })
        })
      },
    }
  },
})
