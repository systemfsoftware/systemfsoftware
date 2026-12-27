import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { EXPECTED, FIX, meta, PROPERTY_FILE } from './no-throw-in-property.config.js'
import { isPropCallee } from './prop-call.js'

export type MessageIds = 'throwingUnwrap' | 'throwStatement'

const THROWING_UNWRAPS: ReadonlySet<string> = new Set(['getOrThrow', 'getOrThrowWith'])

const FUNCTIONS: ReadonlySet<string> = new Set([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'FunctionDeclaration',
])

const isPropCallback = (node: ESTree.Node): boolean =>
  node.parent?.type === 'CallExpression' && isPropCallee(node.parent.callee)

/** A function handed straight to a call, or called where it stands, runs when the code around it runs. */
const runsWithItsSurroundings = (node: ESTree.Node): boolean => node.parent?.type === 'CallExpression'

const runsInAProperty = (node: ESTree.Node, inPropertyFile: boolean): boolean => {
  for (let at: ESTree.Node | null = node.parent; at !== null; at = at.parent) {
    if (!FUNCTIONS.has(at.type)) continue
    if (isPropCallback(at) || (inPropertyFile && !runsWithItsSurroundings(at))) return true
  }
  return false
}

const isReadByName = (node: ESTree.Node): boolean => {
  const parent = node.parent
  if (parent === null || parent.type === 'ImportSpecifier') return false
  if (parent.type === 'MemberExpression') return parent.object === node || parent.computed
  return parent.type !== 'Property' || parent.value === node
}

const memberNameOf = ({ computed, property }: ESTree.MemberExpression): string | undefined => {
  if (!computed && property.type === 'Identifier') return property.name
  return computed && property.type === 'Literal' && typeof property.value === 'string' ? property.value : undefined
}

export const noThrowInProperty = defineRule({
  meta,
  create(context: Context) {
    const inPropertyFile = PROPERTY_FILE.test(context.filename)
    const reportWhenRun = (node: ESTree.Node, messageId: MessageIds, written: string): void => {
      if (!runsInAProperty(node, inPropertyFile)) return
      context.report({
        node,
        messageId,
        data: {
          name: `${written} in code a property runs`,
          expected: EXPECTED,
          actual: `${written}, which crashes the run instead of answering false`,
          fix: FIX,
        },
      })
    }
    return {
      MemberExpression(node: ESTree.MemberExpression) {
        const name = memberNameOf(node)
        if (name !== undefined && THROWING_UNWRAPS.has(name)) reportWhenRun(node, 'throwingUnwrap', name)
      },
      Identifier(node) {
        if (THROWING_UNWRAPS.has(node.name) && isReadByName(node)) reportWhenRun(node, 'throwingUnwrap', node.name)
      },
      ThrowStatement(node: ESTree.ThrowStatement) {
        reportWhenRun(node, 'throwStatement', 'throw')
      },
    }
  },
})
