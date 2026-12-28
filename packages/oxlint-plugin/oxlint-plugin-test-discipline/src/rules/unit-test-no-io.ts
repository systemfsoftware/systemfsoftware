import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { INTEGRATION_TEST_BASENAME } from './path.config.js'
import { basenameOf, isUnderSrc } from './path.js'
import { IO_MODULE, meta, Options } from './unit-test-no-io.config.js'

export type MessageIds = 'ioModule'

const UNIT_TEST_BASENAME = /\.test\.tsx?$/u

const isTypeOnly = (node: ESTree.ImportDeclaration): boolean =>
  node.importKind === 'type' ||
  (node.specifiers.length > 0 &&
    node.specifiers.every((specifier) => specifier.type === 'ImportSpecifier' && specifier.importKind === 'type'))

const matchesExtraModule = (module: string, extras: readonly string[]): boolean =>
  extras.some((entry) => module === entry || module.startsWith(`${entry}/`))

export const unitTestNoIo = defineRule({
  meta,
  create(context: Context) {
    const filename = context.filename
    const name = basenameOf(filename)
    if (!isUnderSrc(filename) || !UNIT_TEST_BASENAME.test(name) || INTEGRATION_TEST_BASENAME.test(name)) return {}
    const decoded = S.decodeUnknownOption(Options)(context.options[0] ?? {})
    const extraIoModules: ReadonlyArray<string> = Option.match(decoded, {
      onNone: () => [],
      onSome: (options) => options.extraIoModules,
    })
    const refuse = (node: ESTree.Node, module: string): void => {
      if (IO_MODULE.test(module) || matchesExtraModule(module, extraIoModules)) {
        context.report({ node, messageId: 'ioModule', data: { module } })
      }
    }
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (!isTypeOnly(node)) refuse(node, node.source.value)
      },
      ImportExpression(node: ESTree.ImportExpression) {
        if (node.source.type === 'Literal' && typeof node.source.value === 'string') refuse(node, node.source.value)
      },
    }
  },
})
