import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { meta } from './properties-only-for-workflows.config.js'

export type MessageIds = 'propertyOutsideItsModule' | 'workflowExampleFile'

const WORKFLOW_PROPERTY_FILE = /\.workflow\.property\.test\.tsx?$/u
const WORKFLOW_EXAMPLE_FILE = /\.workflow\.test\.tsx?$/u
const LANES: ReadonlySet<string> = new Set(['effect', 'live', 'scoped', 'scopedLive'])
const MODIFIERS: ReadonlySet<string> = new Set(['only', 'skip', 'todo'])
const TESTERS: ReadonlySet<string> = new Set(['it', 'test'])

const memberNameOf = (node: ESTree.MemberExpression): string | undefined => {
  if (node.property.type === 'Literal') return String(node.property.value)
  return !node.computed && node.property.type === 'Identifier' ? node.property.name : undefined
}

const isTester = (node: ESTree.CallExpression['callee']): boolean => {
  if (node.type === 'Identifier') return TESTERS.has(node.name)
  return node.type === 'MemberExpression' && LANES.has(memberNameOf(node) ?? '') && isTester(node.object)
}

const isPropertyCallee = (callee: ESTree.CallExpression['callee']): boolean => {
  if (callee.type !== 'MemberExpression') return false
  const name = memberNameOf(callee) ?? ''
  return name === 'prop' ? isTester(callee.object) : MODIFIERS.has(name) && isPropertyCallee(callee.object)
}

export const propertiesOnlyForWorkflows = defineRule({
  meta,
  create(context: Context) {
    if (WORKFLOW_PROPERTY_FILE.test(context.filename)) return {}
    return {
      Program(node: ESTree.Program) {
        if (WORKFLOW_EXAMPLE_FILE.test(context.filename)) context.report({ node, messageId: 'workflowExampleFile' })
      },
      CallExpression(node: ESTree.CallExpression) {
        if (isPropertyCallee(node.callee)) context.report({ node, messageId: 'propertyOutsideItsModule' })
      },
    }
  },
})
