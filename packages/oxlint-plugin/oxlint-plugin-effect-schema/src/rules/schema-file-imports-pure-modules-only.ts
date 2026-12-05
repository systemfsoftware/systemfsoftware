import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isEffectBarrel, isImportMetaVitestTest, isInsideConsequent } from '@systemfsoftware/oxlint-import-origin'
import { isPackageOfEnclosingWorkspace } from '@systemfsoftware/oxlint-import-origin/workspace'
import { SCHEMA_FILE_SUFFIX } from './schema-declaration-location.config.js'
import { basenameOf } from './schema-declaration-location.js'
import {
  BARREL_ACTUAL,
  isAllowedEffectModule,
  isAllowedImportSource,
  meta,
  PURE_IMPORT_ACTUAL,
  PURE_IMPORT_EXPECTED,
  PURE_IMPORT_FIX,
  RUNTIME_ERROR_MARKERS,
  RUNTIME_MODULE,
  RUNTIME_ROOT_NAME,
  RUNTIME_USE_ACTUAL,
} from './schema-file-imports-pure-modules-only.config.js'

export type MessageIds = 'nonPureImport'

const specifierIsTypeOnly = (specifier: ESTree.Node): boolean =>
  ('importKind' in specifier && specifier.importKind === 'type') ||
  ('exportKind' in specifier && specifier.exportKind === 'type')

const allSpecifiersTypeOnly = (specifiers: readonly ESTree.Node[]): boolean =>
  specifiers.length > 0 && specifiers.every(specifierIsTypeOnly)

const importedNameOf = (specifier: ESTree.ImportSpecifier): string =>
  specifier.imported.type === 'Identifier' ? specifier.imported.name : String(specifier.imported.value)

const TYPE_POSITION_PARENTS: ReadonlySet<string> = new Set(['TSQualifiedName', 'TSTypeQuery', 'TSTypeReference'])

// A type position is erased at compile time, so it cannot reach the runtime's run machinery, unless the qualified
// name is the module reference of `import run = Runtime.makeRunMain`, which aliases a value.
const isErasedTypePosition = (node: ESTree.Node): boolean => {
  if (!TYPE_POSITION_PARENTS.has(node.type)) return false
  let current: ESTree.Node = node
  while (current.parent?.type === 'TSQualifiedName') current = current.parent
  return current.parent?.type !== 'TSImportEqualsDeclaration'
}

const REQUIRE_HOSTS: ReadonlySet<string> = new Set(['module', 'globalThis', 'process', 'require'])

const rootOf = (node: ESTree.Node): ESTree.Node => (node.type === 'MemberExpression' ? rootOf(node.object) : node)

const isRequireKey = (member: ESTree.MemberExpression): boolean =>
  member.computed
    ? member.property.type === 'Literal' && member.property.value === 'require'
    : member.property.type === 'Identifier' && member.property.name === 'require'

// `require(...)` and a `.require` reached from `module`, `globalThis`, `process` or `require` itself
// (`process.mainModule.require`, `require.main.require`) load a module; another object's `.require` does not.
const isRequireCallee = (callee: ESTree.Node): boolean => {
  if (callee.type === 'Identifier') return callee.name === 'require'
  if (callee.type !== 'MemberExpression' || !isRequireKey(callee)) return false
  const root = rootOf(callee.object)
  return root.type === 'Identifier' && REQUIRE_HOSTS.has(root.name)
}

const exportedNameOf = (specifier: ESTree.ExportSpecifier): string =>
  specifier.local.type === 'Literal' ? String(specifier.local.value) : specifier.local.name

/** The use a reference to a `Runtime` binding makes, or null when it reads an admitted error marker. */
const runtimeUseOf = (
  reference: ESTree.Node & { readonly name: string; readonly parent: ESTree.Node },
): { readonly node: ESTree.Node; readonly use: string } | null => {
  const parent = reference.parent
  if (isErasedTypePosition(parent)) return null
  // `export type { Runtime }` re-exports only the type.
  if (parent.type === 'ExportSpecifier' && (specifierIsTypeOnly(parent) || specifierIsTypeOnly(parent.parent))) {
    return null
  }
  // `import code = Runtime.errorExitCode` aliases an admitted marker.
  if (
    parent.type === 'TSQualifiedName' &&
    parent.left === reference &&
    parent.parent?.type === 'TSImportEqualsDeclaration' &&
    RUNTIME_ERROR_MARKERS.has(parent.right.name)
  ) {
    return null
  }
  if (parent.type !== 'MemberExpression' || parent.object !== reference) {
    return { node: reference, use: `\`${reference.name}\` as a value` }
  }
  if (parent.computed || parent.property.type !== 'Identifier') {
    return { node: parent, use: `a computed member of \`${reference.name}\`` }
  }
  if (RUNTIME_ERROR_MARKERS.has(parent.property.name)) return null
  return { node: parent, use: `\`${reference.name}.${parent.property.name}\`` }
}

export const schemaFileImportsPureModulesOnly = defineRule({
  meta,
  create(context: Context) {
    const basename = basenameOf(context.filename)
    if (!basename.endsWith(SCHEMA_FILE_SUFFIX)) return {}

    const report = (node: ESTree.Node, name: string, actual: string): void => {
      context.report({
        node,
        messageId: 'nonPureImport',
        data: { name, expected: PURE_IMPORT_EXPECTED, actual, fix: PURE_IMPORT_FIX },
      })
    }

    const reportSource = (node: ESTree.Node, name: string, source: string): void => {
      if (isAllowedImportSource(source) || isPackageOfEnclosingWorkspace(source, context.filename)) return
      report(node, name, PURE_IMPORT_ACTUAL.replace('{{source}}', source))
    }

    // A whole-module form (dynamic import, require) cannot be judged by imported name, so an effect barrel is refused.
    const reportUnjudgedSource = (node: ESTree.Node, name: string, source: string): void => {
      if (isEffectBarrel(source)) {
        report(node, name, PURE_IMPORT_ACTUAL.replace('{{source}}', source))
        return
      }
      reportSource(node, name, source)
    }

    const reportRuntimeUses = (specifier: ESTree.Node): void => {
      for (const variable of context.sourceCode.getDeclaredVariables(specifier)) {
        if (variable.references.length === 0) {
          report(
            specifier,
            'a use of Runtime',
            RUNTIME_USE_ACTUAL.replace('{{use}}', `an unused import of \`${variable.name}\``),
          )
        }
        for (const reference of variable.references) {
          const found = runtimeUseOf(reference.identifier)
          if (found !== null) report(found.node, 'a use of Runtime', RUNTIME_USE_ACTUAL.replace('{{use}}', found.use))
        }
      }
    }

    const reportRuntimeModule = (node: ESTree.ImportDeclaration): void => {
      for (const specifier of node.specifiers) {
        if (specifierIsTypeOnly(specifier)) continue
        if (specifier.type === 'ImportNamespaceSpecifier') {
          reportRuntimeUses(specifier)
          continue
        }
        if (specifier.type === 'ImportSpecifier') {
          const name = importedNameOf(specifier)
          if (RUNTIME_ERROR_MARKERS.has(name)) continue
          report(
            specifier,
            'a value import',
            RUNTIME_USE_ACTUAL.replace('{{use}}', `\`${name}\` from ${RUNTIME_MODULE}`),
          )
          continue
        }
        report(
          specifier,
          'a value import',
          RUNTIME_USE_ACTUAL.replace('{{use}}', `a default import of ${RUNTIME_MODULE}`),
        )
      }
    }

    const reportEffectBarrel = (node: ESTree.ImportDeclaration, source: string): void => {
      const impure: string[] = []
      for (const specifier of node.specifiers) {
        if (specifierIsTypeOnly(specifier)) continue
        if (specifier.type === 'ImportSpecifier') {
          const name = importedNameOf(specifier)
          if (source === 'effect' && name === RUNTIME_ROOT_NAME) {
            reportRuntimeUses(specifier)
            continue
          }
          if (!isAllowedEffectModule(source, name)) impure.push(name)
          continue
        }
        impure.push(specifier.local.name)
      }
      if (impure.length === 0) return
      report(
        node,
        'a value import',
        BARREL_ACTUAL.replace('{{source}}', source).replace('{{names}}', impure.join(', ')),
      )
    }

    const guards: ESTree.IfStatement[] = []
    const insideVitestGuard = (node: ESTree.Node): boolean =>
      guards.some((guard) => isInsideConsequent(node, guard.consequent))

    return {
      IfStatement(node: ESTree.IfStatement) {
        if (isImportMetaVitestTest(node.test)) guards.push(node)
      },
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (node.importKind === 'type' || allSpecifiersTypeOnly(node.specifiers)) return
        const source = node.source.value
        if (source === RUNTIME_MODULE && node.specifiers.length > 0) {
          reportRuntimeModule(node)
          return
        }
        if (isEffectBarrel(source)) {
          reportEffectBarrel(node, source)
          return
        }
        reportSource(node, 'a value import', source)
      },
      ImportExpression(node: ESTree.ImportExpression) {
        if (insideVitestGuard(node)) return
        if (node.source.type === 'Literal' && typeof node.source.value === 'string') {
          reportUnjudgedSource(node, 'a dynamic import', node.source.value)
          return
        }
        report(node, 'a dynamic import', PURE_IMPORT_ACTUAL.replace('{{source}}', '<dynamic>'))
      },
      CallExpression(node: ESTree.CallExpression) {
        if (!isRequireCallee(node.callee)) return
        if (insideVitestGuard(node)) return
        const [source] = node.arguments
        if (source !== undefined && source.type === 'Literal' && typeof source.value === 'string') {
          reportUnjudgedSource(node, 'a require call', source.value)
          return
        }
        report(node, 'a require call', PURE_IMPORT_ACTUAL.replace('{{source}}', '<dynamic>'))
      },
      TSImportEqualsDeclaration(node: ESTree.TSImportEqualsDeclaration) {
        if (node.importKind === 'type' || node.moduleReference.type !== 'TSExternalModuleReference') return
        const source = node.moduleReference.expression.value
        if (source === RUNTIME_MODULE) {
          reportRuntimeUses(node)
          return
        }
        reportUnjudgedSource(node, 'a require import', source)
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        if (node.source === null) return
        if (node.exportKind === 'type' || allSpecifiersTypeOnly(node.specifiers)) return
        const source = node.source.value
        if (source !== RUNTIME_MODULE && !isEffectBarrel(source)) {
          reportSource(node, 'a re-export', source)
          return
        }
        // A re-export from an effect barrel or effect/Runtime is judged name by name, like an import.
        const impure = node.specifiers
          .filter((specifier) => !specifierIsTypeOnly(specifier))
          .map(exportedNameOf)
          .filter((name) =>
            source === RUNTIME_MODULE
              ? !RUNTIME_ERROR_MARKERS.has(name)
              : name === RUNTIME_ROOT_NAME || !isAllowedEffectModule(source, name)
          )
        if (impure.length === 0) return
        report(node, 'a re-export', BARREL_ACTUAL.replace('{{source}}', source).replace('{{names}}', impure.join(', ')))
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        if (node.exportKind === 'type') return
        reportUnjudgedSource(node, 'a re-export', node.source.value)
      },
    }
  },
})
