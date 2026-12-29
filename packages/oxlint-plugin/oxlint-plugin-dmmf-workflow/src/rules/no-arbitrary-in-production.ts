import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import {
  type ImportOrigin,
  isImportMetaVitestTest,
  isInsideConsequent,
  originMemberSequence,
  resolveImportOrigin,
} from '@systemfsoftware/oxlint-import-origin'
import {
  ANNOTATION_ACTUAL_TEMPLATE,
  ANNOTATION_EXPECTED,
  ANNOTATION_FIX_TEMPLATE,
  ANNOTATION_KEYS,
  IMPORT_ACTUAL_TEMPLATE,
  IMPORT_EXPECTED,
  IMPORT_FIX,
  meta,
  USE_ACTUAL_TEMPLATE,
  USE_EXPECTED,
  USE_FIX,
} from './no-arbitrary-in-production.config.js'
import { isOutsideProductionScope } from './workflow-match-exhaustive.config.js'

export type MessageIds = 'arbitraryAnnotation' | 'arbitraryImport' | 'arbitraryUse'

const EFFECT_ROOT = 'effect'
const SCHEMA_MODULE = 'effect/Schema'
const SCHEMA_BARREL = 'Schema'
const ARBITRARY_MODULE = 'effect/Arbitrary'
const FAST_CHECK_PACKAGE = 'fast-check'
const FAST_CHECK_MODULE = 'effect/testing/FastCheck'
const TESTING_MODULE = 'effect/testing'

const ANNOTATE_MEMBERS: ReadonlySet<string> = new Set(['annotate', 'annotateEncoded', 'annotateKey'])
const DECLARE_MEMBERS: ReadonlySet<string> = new Set(['declare', 'instanceOf'])
const FILTER_MEMBERS: ReadonlySet<string> = new Set(['makeFilter', 'makeFilterGroup'])
const MAX_ALIAS_HOPS = 8

type GetScope = (node: ESTree.Node) => unknown

interface VariableLike {
  readonly defs: readonly { readonly node: ESTree.Node }[]
}

interface ScopeLike {
  readonly upper: ScopeLike | null
  readonly set: ReadonlyMap<string, VariableLike>
}

const isScopeLike = (value: unknown): value is ScopeLike =>
  typeof value === 'object' && value !== null && 'set' in value && 'upper' in value

const localVariable = (name: string, getScope: GetScope, node: ESTree.Node): VariableLike | null => {
  const start = getScope(node)
  if (!isScopeLike(start)) return null
  for (let scope: ScopeLike | null = start; scope !== null; scope = scope.upper) {
    const variable = scope.set.get(name)
    if (variable !== undefined) return variable
  }
  return null
}

const isValueWrapper = (
  node: ESTree.Node,
): node is ESTree.Node & { readonly expression: ESTree.Node } =>
  node.type === 'TSAsExpression' ||
  node.type === 'TSSatisfiesExpression' ||
  node.type === 'TSNonNullExpression' ||
  node.type === 'TSTypeAssertion'

const expressionInner = (node: ESTree.Node): ESTree.Node => {
  let current = node
  while (isValueWrapper(current)) current = current.expression
  return current
}

const staticMemberName = (node: ESTree.Node): string | null => {
  if (node.type !== 'MemberExpression') return null
  if (!node.computed && node.property.type === 'Identifier') return node.property.name
  if (node.property.type === 'Literal' && typeof node.property.value === 'string') return node.property.value
  if (
    node.computed &&
    node.property.type === 'TemplateLiteral' &&
    node.property.expressions.length === 0
  ) {
    return node.property.quasis[0]?.value.cooked ?? null
  }
  return null
}

const propertyKeyName = (node: ESTree.Node): string | null => {
  if (node.type !== 'Property') return null
  if (!node.computed && node.key.type === 'Identifier') return node.key.name
  if (node.key.type === 'Literal' && typeof node.key.value === 'string') return node.key.value
  if (node.key.type === 'TemplateLiteral' && node.key.expressions.length === 0) {
    return node.key.quasis[0]?.value.cooked ?? null
  }
  return null
}

const inInSourceTest = (node: ESTree.Node): boolean => {
  for (let current: ESTree.Node | null = node.parent; current !== null; current = current.parent) {
    if (
      current.type === 'IfStatement' &&
      isImportMetaVitestTest(current.test) &&
      isInsideConsequent(node, current.consequent)
    ) return true
  }
  return false
}

const isTypeOnlySpecifier = (specifier: ESTree.Node): boolean =>
  ('importKind' in specifier && specifier.importKind === 'type') ||
  ('exportKind' in specifier && specifier.exportKind === 'type')

const valueSpecifiersOf = (node: ESTree.ImportDeclaration): readonly ESTree.Node[] =>
  node.importKind === 'type' ? [] : node.specifiers.filter((specifier) => !isTypeOnlySpecifier(specifier))

const isTypeOnlyImport = (node: ESTree.ImportDeclaration): boolean =>
  node.importKind === 'type' || (node.specifiers.length > 0 && valueSpecifiersOf(node).length === 0)

const importedNameOf = (specifier: ESTree.Node): string | null => {
  if (specifier.type !== 'ImportSpecifier') return null
  const imported = specifier.imported
  if (imported.type === 'Identifier') return imported.name
  return imported.type === 'Literal' && typeof imported.value === 'string' ? imported.value : null
}

const exportLocalNameOf = (specifier: ESTree.Node): string | null => {
  if (specifier.type !== 'ExportSpecifier') return null
  const local = specifier.local
  if (local.type === 'Identifier') return local.name
  return local.type === 'Literal' && typeof local.value === 'string' ? local.value : null
}

const bannedModuleSource = (source: string): boolean =>
  source === ARBITRARY_MODULE ||
  source === FAST_CHECK_MODULE ||
  source === FAST_CHECK_PACKAGE ||
  source.startsWith(`${FAST_CHECK_PACKAGE}/`)

interface BannedExport {
  readonly key: string
  readonly display: string
}

const bannedExportOf = (source: string, importedName: string): BannedExport | null => {
  if (source === EFFECT_ROOT && importedName === 'Arbitrary') {
    return { key: 'effect:Arbitrary', display: 'Arbitrary' }
  }
  if (source === EFFECT_ROOT && importedName === 'FastCheck') {
    return { key: 'effect:FastCheck', display: 'FastCheck' }
  }
  if (source === SCHEMA_MODULE && importedName === 'toArbitrary') {
    return { key: 'effect/Schema:toArbitrary', display: 'Schema.toArbitrary' }
  }
  if (source === TESTING_MODULE && importedName === 'FastCheck') {
    return { key: 'effect/testing:FastCheck', display: 'FastCheck' }
  }
  return null
}

const bannedUseOf = (origin: ImportOrigin): BannedExport | null => {
  const sequence = originMemberSequence(origin)
  if (bannedModuleSource(origin.source)) {
    return {
      key: `module:${origin.source}`,
      display: sequence.length > 0 ? sequence.join('.') : origin.source,
    }
  }
  if (origin.source === EFFECT_ROOT) {
    if (sequence[0] === 'Arbitrary') return { key: 'effect:Arbitrary', display: 'Arbitrary' }
    if (sequence[0] === 'FastCheck') return { key: 'effect:FastCheck', display: 'FastCheck' }
    if (sequence[0] === SCHEMA_BARREL && sequence[1] === 'toArbitrary') {
      return { key: 'effect:Schema.toArbitrary', display: 'Schema.toArbitrary' }
    }
  }
  if (origin.source === SCHEMA_MODULE && sequence[0] === 'toArbitrary') {
    return { key: 'effect/Schema:toArbitrary', display: 'Schema.toArbitrary' }
  }
  if (origin.source === TESTING_MODULE && sequence[0] === 'FastCheck') {
    return { key: 'effect/testing:FastCheck', display: 'FastCheck' }
  }
  return null
}

const schemaMemberOf = (origin: ImportOrigin): string | null => {
  const sequence = originMemberSequence(origin)
  if (origin.source === SCHEMA_MODULE) return sequence.length === 1 ? sequence[0] ?? null : null
  if (origin.source === EFFECT_ROOT && sequence[0] === SCHEMA_BARREL) {
    return sequence.length === 2 ? sequence[1] ?? null : null
  }
  return null
}

type ReceiverKind = 'schema' | 'notSchema' | 'unresolved'

const PLAIN_NON_SCHEMA_NODES: Readonly<Record<string, true>> = {
  ObjectExpression: true,
  NewExpression: true,
  ArrayExpression: true,
  Literal: true,
  FunctionExpression: true,
  ArrowFunctionExpression: true,
  ClassExpression: true,
}

const receiverRootOf = (raw: ESTree.Node): ESTree.Node => {
  let current = expressionInner(raw)
  for (let hop = 0; hop < MAX_ALIAS_HOPS; hop += 1) {
    if (current.type === 'MemberExpression') {
      current = expressionInner(current.object)
      continue
    }
    if (current.type === 'CallExpression') {
      const callee = expressionInner(current.callee)
      if (callee.type === 'MemberExpression') {
        current = expressionInner(callee.object)
        continue
      }
    }
    return current
  }
  return current
}

const receiverKindOf = (
  raw: ESTree.Node,
  getScope: GetScope,
  hops: number,
): ReceiverKind => {
  if (hops > MAX_ALIAS_HOPS) return 'unresolved'
  const root = receiverRootOf(raw)
  if (PLAIN_NON_SCHEMA_NODES[root.type] === true) return 'notSchema'
  const origin = resolveImportOrigin(root, getScope)
  if (origin !== null) return 'schema'
  if (root.type !== 'Identifier') return 'unresolved'
  const variable = localVariable(root.name, getScope, root)
  if (variable === null) return 'unresolved'
  for (const def of variable.defs) {
    const declarator = def.node
    if (declarator.type !== 'VariableDeclarator') continue
    const declaration: ESTree.Node & { readonly init?: ESTree.Node | null } = declarator
    const init = declaration.init
    if (init === null || init === undefined) continue
    return receiverKindOf(init, getScope, hops + 1)
  }
  return 'unresolved'
}

const annotationArgumentIndex = (
  call: ESTree.CallExpression,
  getScope: GetScope,
): number | null => {
  const callee = call.callee
  const methodName = staticMemberName(callee)
  if (methodName !== null && ANNOTATE_MEMBERS.has(methodName)) {
    if (callee.type !== 'MemberExpression') return null
    return receiverKindOf(callee.object, getScope, 0) === 'notSchema' ? null : 0
  }
  const origin = resolveImportOrigin(callee, getScope)
  if (origin === null) return null
  const member = schemaMemberOf(origin)
  if (member === null) return null
  if (ANNOTATE_MEMBERS.has(member)) return 0
  if (DECLARE_MEMBERS.has(member) || FILTER_MEMBERS.has(member)) return 1
  return null
}

const annotationObjectOf = (
  raw: ESTree.Node,
  getScope: GetScope,
  hops: number,
): ESTree.ObjectExpression | null => {
  if (hops > MAX_ALIAS_HOPS) return null
  const node = expressionInner(raw)
  if (node.type === 'ObjectExpression') return node
  if (node.type !== 'Identifier') return null
  const variable = localVariable(node.name, getScope, node)
  if (variable === null) return null
  for (const def of variable.defs) {
    const declarator = def.node
    if (declarator.type !== 'VariableDeclarator') continue
    const declaration: ESTree.Node & { readonly init?: ESTree.Node | null } = declarator
    const init = declaration.init
    if (init === null || init === undefined) continue
    return annotationObjectOf(init, getScope, hops + 1)
  }
  return null
}

type AnnotationProperty = Extract<ESTree.ObjectExpression['properties'][number], { type: 'Property' }>

const annotationPropertiesOf = (
  object: ESTree.ObjectExpression,
  getScope: GetScope,
  hops: number,
  seen: Set<ESTree.ObjectExpression>,
): readonly AnnotationProperty[] => {
  if (seen.has(object)) return []
  seen.add(object)
  const properties: AnnotationProperty[] = []
  for (const property of object.properties) {
    if (property.type === 'Property') {
      properties.push(property)
    } else if (property.type === 'SpreadElement') {
      const spread = annotationObjectOf(property.argument, getScope, hops)
      if (spread !== null) {
        properties.push(...annotationPropertiesOf(spread, getScope, hops, seen))
      }
    }
  }
  return properties
}

export const noArbitraryInProduction = defineRule({
  meta,
  create(context: Context) {
    if (isOutsideProductionScope(context)) return {}
    const getScope: GetScope = context.sourceCode.getScope
    const reportedImportKeys = new Set<string>()
    const reportedModuleSources = new Set<string>()
    const reportedAnnotationProperties = new Set<ESTree.Node>()

    const reportImport = (node: ESTree.Node, name: string, form: string): void => {
      context.report({
        node,
        messageId: 'arbitraryImport',
        data: {
          name,
          expected: IMPORT_EXPECTED,
          actual: IMPORT_ACTUAL_TEMPLATE.replace('{{form}}', form),
          fix: IMPORT_FIX,
        },
      })
    }

    const handleImport = (statement: ESTree.ImportDeclaration): void => {
      if (isTypeOnlyImport(statement)) return
      const source = statement.source.value
      if (bannedModuleSource(source)) {
        reportedModuleSources.add(source)
        reportImport(statement, `an import of ${source}`, `a value import of ${source}`)
        return
      }
      for (const specifier of valueSpecifiersOf(statement)) {
        const importedName = importedNameOf(specifier)
        if (importedName === null) continue
        const banned = bannedExportOf(source, importedName)
        if (banned === null) continue
        reportedImportKeys.add(banned.key)
        reportImport(
          specifier,
          `an import of ${banned.display} from ${source}`,
          `an import of ${banned.display} from ${source}`,
        )
      }
    }

    const handleExport = (statement: ESTree.ExportNamedDeclaration | ESTree.ExportAllDeclaration): void => {
      if (statement.source === null || statement.source === undefined) return
      if (statement.exportKind === 'type') return
      if (
        statement.type === 'ExportNamedDeclaration' &&
        statement.specifiers.length > 0 &&
        statement.specifiers.every(isTypeOnlySpecifier)
      ) return
      const source = statement.source.value
      if (bannedModuleSource(source)) {
        reportedModuleSources.add(source)
        reportImport(statement, `a re-export from ${source}`, `a re-export from ${source}`)
        return
      }
      if (statement.type !== 'ExportNamedDeclaration') return
      for (const specifier of statement.specifiers) {
        if (isTypeOnlySpecifier(specifier)) continue
        const localName = exportLocalNameOf(specifier)
        if (localName === null) continue
        const banned = bannedExportOf(source, localName)
        if (banned === null) continue
        reportedImportKeys.add(banned.key)
        reportImport(
          specifier,
          `a re-export of ${banned.display} from ${source}`,
          `a re-export of ${banned.display} from ${source}`,
        )
      }
    }

    return {
      Program(node: ESTree.Program) {
        for (const statement of node.body) {
          if (statement.type === 'ImportDeclaration') handleImport(statement)
          else if (statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportAllDeclaration') {
            handleExport(statement)
          }
        }
      },
      ImportExpression(node: ESTree.ImportExpression) {
        if (inInSourceTest(node)) return
        const source = node.source
        if (source.type !== 'Literal' || typeof source.value !== 'string') return
        if (!bannedModuleSource(source.value)) return
        reportImport(
          node,
          `a dynamic import of ${source.value}`,
          `import('${source.value}') at run time`,
        )
      },
      CallExpression(node: ESTree.CallExpression) {
        if (inInSourceTest(node)) return
        const index = annotationArgumentIndex(node, getScope)
        if (index === null) return
        const argument = node.arguments[index]
        if (argument === undefined || argument.type === 'SpreadElement') return
        const object = annotationObjectOf(argument, getScope, 0)
        if (object === null) return
        for (const property of annotationPropertiesOf(object, getScope, 0, new Set())) {
          if (reportedAnnotationProperties.has(property)) continue
          const key = propertyKeyName(property)
          if (key === null || !ANNOTATION_KEYS.includes(key)) continue
          reportedAnnotationProperties.add(property)
          context.report({
            node: property,
            messageId: 'arbitraryAnnotation',
            data: {
              name: key,
              expected: ANNOTATION_EXPECTED,
              actual: ANNOTATION_ACTUAL_TEMPLATE.replace('{{key}}', key),
              fix: ANNOTATION_FIX_TEMPLATE.replace('{{key}}', key),
            },
          })
        }
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (inInSourceTest(node)) return
        const parent: ESTree.Node | null = node.parent
        if (parent !== null && parent.type === 'MemberExpression' && parent.object === node) return
        const origin = resolveImportOrigin(node, getScope)
        if (origin === null) return
        const banned = bannedUseOf(origin)
        if (banned === null) return
        if (bannedModuleSource(origin.source)) {
          if (reportedModuleSources.has(origin.source)) return
        } else if (reportedImportKeys.has(banned.key)) {
          return
        }
        context.report({
          node,
          messageId: 'arbitraryUse',
          data: {
            name: `a use of ${banned.display}`,
            expected: USE_EXPECTED,
            actual: USE_ACTUAL_TEMPLATE.replace('{{member}}', banned.display),
            fix: USE_FIX,
          },
        })
      },
    }
  },
})
