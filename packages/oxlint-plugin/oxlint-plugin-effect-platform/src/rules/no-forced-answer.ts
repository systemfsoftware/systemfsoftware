import { defineRule } from '@oxlint/plugins'
import type { ESTree } from '@oxlint/plugins'
import type { IdentifierNode } from './scope.js'

import { isExemptErrorSource, isInSourceTest, originPathOf, variableOfBinding } from './error-propagation-origin.js'
import type { GetScope } from './error-propagation-origin.js'
import { ERROR_LINE_QUESTION, FORCED_ANSWER_EXPORTS, metaNoForcedAnswer } from './error-propagation.config.js'

const originLabel = (path: string): string => path.replaceAll('/', '.')

interface AnswerFix {
  readonly typedCall: string
}

const fixOf = (path: string): AnswerFix => {
  if (path.startsWith('Option/')) {
    return {
      typedCall:
        'let the typed error travel: use Effect.fromOption(option) or Option.match(option, { onSome, onNone })',
    }
  }
  if (path.startsWith('Result/')) {
    return {
      typedCall:
        'let the typed error travel: use Effect.fromResult(result) or Result.match(result, { onSuccess, onFailure })',
    }
  }
  if (path.startsWith('UndefinedOr/')) {
    return {
      typedCall: 'let the typed error travel: use Option.fromNullishOr(value) and handle both cases with Option.match',
    }
  }
  if (path.startsWith('AsyncResult/') || path.startsWith('reactivity/AsyncResult/')) {
    return { typedCall: 'let the typed error travel: use AsyncResult.match(result, { onSuccess, onFailure })' }
  }
  if (path === 'Schema/decodeSync' || path === 'Schema/decodeUnknownSync') {
    const call = path === 'Schema/decodeSync'
      ? 'Schema.decodeEffect(<Schema>)(input)'
      : 'Schema.decodeUnknownEffect(<Schema>)(input)'
    return { typedCall: `let SchemaError travel: use ${call}` }
  }
  if (path === 'Schema/encodeSync' || path === 'Schema/encodeUnknownSync') {
    const call = path === 'Schema/encodeSync'
      ? 'Schema.encodeEffect(<Schema>)(value)'
      : 'Schema.encodeUnknownEffect(<Schema>)(value)'
    return {
      typedCall:
        `let SchemaError travel: use Failure.encodeJson(value) for a value already typed as Schema.Json, or ${call} for a schema with a refinement or transform`,
    }
  }
  return { typedCall: 'handle both cases with match(...) or convert to Effect and let the caller handle it' }
}

export const noForcedAnswer = defineRule({
  meta: metaNoForcedAnswer,
  create(context) {
    if (isExemptErrorSource(context.filename)) return {}
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    const reported = new WeakSet<ESTree.Node>()

    const report = (node: ESTree.Node, path: string): void => {
      if (reported.has(node)) return
      reported.add(node)
      context.report({
        node,
        messageId: 'forcedAnswer',
        data: {
          found: originLabel(path),
          question: ERROR_LINE_QUESTION,
          ...fixOf(path),
          literalCall: '<Schema>.make({ ... })',
        },
      })
    }

    const reportForcedOrigin = (node: ESTree.Node): boolean => {
      if (reported.has(node)) return true
      const path = originPathOf(node, getScope)
      if (path === null || !FORCED_ANSWER_EXPORTS.has(path)) return false
      report(node, path)
      return true
    }

    const isReferencedAlias = (node: ESTree.Node): boolean => {
      const parent = node.parent
      if (parent === null || parent.type !== 'VariableDeclarator' || parent.init !== node) return false
      if (parent.id.type !== 'Identifier') return false
      const variable = variableOfBinding(parent.id, getScope)
      if (variable === null) return false
      return variable.references.some((reference) => reference.identifier !== parent.id)
    }

    return {
      CallExpression(node: ESTree.CallExpression) {
        if (isInSourceTest(node)) return
        if (reportForcedOrigin(node.callee)) {
          reported.add(node)
          return
        }
        for (const argument of node.arguments) {
          if (argument.type === 'SpreadElement') continue
          reportForcedOrigin(argument)
        }
      },
      MemberExpression(node: ESTree.MemberExpression) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        reportForcedOrigin(node)
      },
      Identifier(node: IdentifierNode) {
        if (reported.has(node) || isInSourceTest(node) || isReferencedAlias(node)) return
        reportForcedOrigin(node)
      },
    }
  },
})
