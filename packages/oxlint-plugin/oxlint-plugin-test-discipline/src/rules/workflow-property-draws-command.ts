import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { commandOriginOf, type ExportOrigin, moduleFileOf, originOfExport } from './export-origin.js'
import { basenameOf, isTestFile } from './path.js'
import { isPropCallee } from './prop-call.js'
import { definitionOf, type GetScope, type OptionRead, propOptionOf, unwrap } from './prop-options.js'
import { EXPECTED, FIX, meta, NAME } from './workflow-property-draws-command.config.js'

export type MessageIds = 'foreignDraw'

type Declared = Extract<ExportOrigin, { readonly _tag: 'Declared' }>

const WORKFLOW_MODULE = /\.workflow\.[cm]?[jt]sx?$/

const importedOriginOf = (raw: ESTree.Node, getScope: GetScope, filename: string): ExportOrigin | undefined => {
  const node = unwrap(raw)
  const member = node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    ? node.property.name
    : undefined
  const root = node.type === 'MemberExpression' ? unwrap(node.object) : node
  if (root.type !== 'Identifier' || (node.type === 'MemberExpression' && member === undefined)) return undefined
  const definition = definitionOf(root, getScope)
  const declaration = definition?.parent
  if (definition?.type !== 'ImportBinding' || declaration?.type !== 'ImportDeclaration') return undefined
  const file = moduleFileOf(declaration.source.value, filename)
  if (file === undefined) return undefined
  const specifier = definition.node
  if (specifier.type === 'ImportNamespaceSpecifier') {
    return member === undefined ? undefined : originOfExport(file, member)
  }
  const imported = specifier.type === 'ImportSpecifier'
    ? (specifier.imported.type === 'Literal' ? String(specifier.imported.value) : specifier.imported.name)
    : 'default'
  const origin = originOfExport(file, imported)
  if (member === undefined) return origin
  return origin._tag === 'Namespace' ? originOfExport(origin.file, member) : undefined
}

const workflowOf = (raw: ESTree.Node, getScope: GetScope, filename: string): Declared | undefined => {
  const subject = unwrap(raw)
  const origin = importedOriginOf(subject, getScope, filename) ??
    (subject.type === 'MemberExpression' ? importedOriginOf(subject.object, getScope, filename) : undefined)
  return origin?._tag === 'Declared' && WORKFLOW_MODULE.test(basenameOf(origin.file)) ? origin : undefined
}

const wrongDrawOf = (
  read: OptionRead,
  workflow: Declared,
  getScope: GetScope,
  filename: string,
): string | undefined => {
  if (read._tag === 'None') return 'no of at all'
  const list = read._tag === 'Found' ? unwrap(read.node) : undefined
  if (list?.type !== 'ArrayExpression') return 'an of the rule cannot read as an array literal'
  const [element, ...others] = list.elements
  if (element === undefined || element === null || others.length > 0) {
    return `${list.elements.length} drawn values instead of the one command`
  }
  const drawn = importedOriginOf(element, getScope, filename)
  if (drawn === undefined) return 'a value built or declared in the test file'
  const command = commandOriginOf(workflow.file, workflow.name)
  if (command._tag !== 'Declared') {
    return `a draw the rule cannot compare, because ${workflow.name} names no traceable class as its command`
  }
  return drawn._tag === 'Declared' && drawn.file === command.file && drawn.name === command.name
    ? undefined
    : `a schema other than ${command.name}, the command of ${workflow.name}`
}

export const workflowPropertyDrawsCommand = defineRule({
  meta,
  create(context: Context) {
    if (!isTestFile(basenameOf(context.filename))) return {}
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    return {
      CallExpression(node: ESTree.CallExpression) {
        if (!isPropCallee(node.callee)) return
        const subject = propOptionOf(node, 'subject', getScope)
        if (subject._tag !== 'Found') return
        const workflow = workflowOf(subject.node, getScope, context.filename)
        if (workflow === undefined) return
        const read = propOptionOf(node, 'of', getScope)
        const actual = wrongDrawOf(read, workflow, getScope, context.filename)
        if (actual === undefined) return
        context.report({
          node: read._tag === 'Found' ? read.node : node,
          messageId: 'foreignDraw',
          data: { name: NAME, expected: EXPECTED, actual, fix: FIX },
        })
      },
    }
  },
})
