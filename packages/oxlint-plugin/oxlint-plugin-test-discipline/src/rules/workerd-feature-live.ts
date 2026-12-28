import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { directoriesOf } from './path.js'
import { meta, Options } from './workerd-feature-live.config.js'

export type MessageIds = 'notLive' | 'configurationError'

const GHERKIN = '@systemfsoftware/effect-gherkin-spec'

const identifierName = (node: ESTree.Node | null): string | undefined =>
  node !== null && node.type === 'Identifier' ? node.name : undefined

const memberMethod = (member: ESTree.MemberExpression): string | undefined => {
  if (member.computed && member.property.type === 'Literal' && typeof member.property.value === 'string') {
    return member.property.value
  }
  return identifierName(member.property)
}

const stepUp = (node: ESTree.Node): ESTree.Node => {
  const parent = node.parent
  return parent !== null && (parent.type === 'ParenthesizedExpression' || parent.type === 'ChainExpression')
    ? parent
    : node
}

const builderMethodsAfter = (feature: ESTree.CallExpression): ReadonlyArray<string> => {
  const methods: Array<string> = []
  let node: ESTree.Node = feature
  for (;;) {
    node = stepUp(node)
    const member = node.parent
    if (member === null || member.type !== 'MemberExpression' || member.object !== node) return methods
    const memberTop = stepUp(member)
    const call = memberTop.parent
    if (call === null || call.type !== 'CallExpression' || call.callee !== memberTop) return methods
    const method = memberMethod(member)
    if (method !== undefined) methods.push(method)
    node = call
  }
}

export const workerdFeatureLive = defineRule({
  meta,
  create(context: Context) {
    const decoded = S.decodeUnknownOption(Options)(context.options[0] ?? {})
    const lane = Option.match(decoded, {
      onNone: () => undefined,
      onSome: (options) => options.lane,
    })
    const laneFolder = lane?.trim().replace(/^\/+|\/+$/g, '')
    if (laneFolder === undefined || laneFolder === '') {
      return {
        Program(node: ESTree.Program) {
          context.report({ node, messageId: 'configurationError' })
        },
      }
    }
    if (!directoriesOf(context.filename).includes(laneFolder)) return {}
    const makeFeatureNames = new Set<string>()
    const featureNames = new Set<string>()
    const namespaceNames = new Set<string>()
    const callsNamespaceMakeFeature = (node: ESTree.Node | null): boolean =>
      node !== null && node.type === 'MemberExpression' && namespaceNames.has(identifierName(node.object) ?? '') &&
      memberMethod(node) === 'makeFeature'
    const callsMakeFeature = (node: ESTree.Node | null): boolean =>
      node !== null && node.type === 'CallExpression' &&
      (makeFeatureNames.has(identifierName(node.callee) ?? '') || callsNamespaceMakeFeature(node.callee))
    const createsFeature = (node: ESTree.CallExpression): boolean =>
      callsMakeFeature(node.callee) || featureNames.has(identifierName(node.callee) ?? '')
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (node.source.value !== GHERKIN) return
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && identifierName(specifier.imported) === 'makeFeature') {
            makeFeatureNames.add(specifier.local.name)
          }
          if (specifier.type === 'ImportNamespaceSpecifier') namespaceNames.add(specifier.local.name)
        }
      },
      VariableDeclarator(node: ESTree.VariableDeclarator) {
        const name = identifierName(node.id)
        if (name !== undefined && callsMakeFeature(node.init)) featureNames.add(name)
      },
      CallExpression(node: ESTree.CallExpression) {
        if (!createsFeature(node)) return
        const methods = builderMethodsAfter(node)
        if (methods.includes('body') && !methods.includes('live')) {
          context.report({ node, messageId: 'notLive', data: { lane: laneFolder } })
        }
      },
    }
  },
})
