import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { meta, Options } from './run-file-default-stack.config.js'

export type MessageIds = 'namedExport' | 'defaultNotStack' | 'configurationError'

const RUN_FILE = /\.run\.ts$/

const nameOf = (node: ESTree.ModuleExportName | null | undefined): string | undefined => {
  if (node === null || node === undefined) return undefined
  if (node.type === 'Identifier') return node.name
  return node.value
}

const bindingNameOf = (pattern: ESTree.BindingPattern): string =>
  pattern.type === 'Identifier' ? pattern.name : 'pattern'

const declarationNameOf = (declaration: ESTree.Declaration | null): string => {
  if (declaration === null) return 'declaration'
  if (declaration.type === 'VariableDeclaration') {
    return declaration.declarations.map((declarator) => bindingNameOf(declarator.id)).join(', ')
  }
  const id = declaration.id
  if (id === null || id === undefined) return declaration.type
  if ('name' in id) return id.name
  if ('value' in id) return id.value
  return declaration.type
}

const stackCall = (node: ESTree.Node, configuredStackNames: ReadonlySet<string>): boolean => {
  if (node.type !== 'CallExpression') return false
  const callee = node.callee
  if (callee.type === 'Identifier') return configuredStackNames.has(callee.name)
  return callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'Alchemy' &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'Stack'
}

const expectedStackOf = (stackPackage: string): string =>
  stackPackage === ''
    ? '`export default Alchemy.Stack(...)`'
    : `\`export default Stack(...)\` imported from \`${stackPackage}\`, or \`export default Alchemy.Stack(...)\``

const stackFixOf = (stackPackage: string): string =>
  stackPackage === ''
    ? 'export the stack directly as `export default Alchemy.Stack(...)`'
    : `import \`Stack\` from \`${stackPackage}\` (or use \`Alchemy.Stack\`) and export the stack directly as \`export default Stack(...)\``

export const runFileDefaultStack = defineRule({
  meta,
  create(context: Context) {
    const decoded = S.decodeUnknownOption(Options)(context.options[0] ?? {})
    if (Option.isNone(decoded)) {
      return {
        Program(node: ESTree.Program) {
          context.report({ node, messageId: 'configurationError' })
        },
      }
    }
    if (!RUN_FILE.test(context.filename)) return {}
    const stackPackage = decoded.value.stackPackage
    const configuredStackNames = new Set<string>()
    const reportNotStack = (node: ESTree.ExportDefaultDeclaration): void => {
      const actual = context.sourceCode.getText(node.declaration).replace(/\s+/gu, ' ').trim()
      context.report({
        node,
        messageId: 'defaultNotStack',
        data: {
          expected: expectedStackOf(stackPackage),
          actual,
          fix: stackFixOf(stackPackage),
        },
      })
    }
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (stackPackage === '' || node.source.value !== stackPackage) return
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && nameOf(specifier.imported) === 'Stack') {
            configuredStackNames.add(specifier.local.name)
          }
        }
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        const declaration = node.declaration ?? null
        if (declaration !== null) {
          context.report({
            node: declaration,
            messageId: 'namedExport',
            data: { name: declarationNameOf(declaration) },
          })
          return
        }
        if (node.specifiers.length === 0) {
          const source = node.source === null || node.source === undefined ? undefined : node.source.value
          context.report({
            node,
            messageId: 'namedExport',
            data: { name: source === undefined ? 'named export' : `export from '${source}'` },
          })
          return
        }
        for (const specifier of node.specifiers) {
          context.report({
            node: specifier,
            messageId: 'namedExport',
            data: { name: nameOf(specifier.exported) ?? nameOf(specifier.local) ?? 'named export' },
          })
        }
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        const source = node.source.value
        const exported = nameOf(node.exported)
        context.report({
          node,
          messageId: 'namedExport',
          data: { name: exported === undefined ? `* from '${source}'` : `* as ${exported} from '${source}'` },
        })
      },
      ExportDefaultDeclaration(node: ESTree.ExportDefaultDeclaration) {
        if (stackCall(node.declaration, configuredStackNames)) return
        reportNotStack(node)
      },
    }
  },
})
