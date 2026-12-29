import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { applicationScopeOf, reportConfigurationError } from './applications.js'
import { isTypeOnly } from './lane.js'
import { GHERKIN_PACKAGE, meta } from './no-integration-test-in-library.config.js'
import { INTEGRATION_TEST_BASENAME } from './path.config.js'
import { basenameOf, isTestFile } from './path.js'

export type MessageIds = 'integrationTestInLibrary' | 'configurationError'

export const noIntegrationTestInLibrary = defineRule({
  meta,
  create(context: Context) {
    const scope = applicationScopeOf(context)
    if (scope === undefined) return reportConfigurationError(context)

    const filename = context.filename
    const name = basenameOf(filename)
    const outsideApplications = !scope.contains(filename)
    const namedIntegration = INTEGRATION_TEST_BASENAME.test(name)
    const testFile = isTestFile(name)
    let reported = false

    const reportOnce = (node: ESTree.Node): void => {
      if (reported) return
      reported = true
      context.report({
        node,
        messageId: 'integrationTestInLibrary',
        data: { name, applications: scope.label },
      })
    }

    const isRuntimeGherkinImport = (source: ESTree.Node | null | undefined): boolean =>
      source !== null && source !== undefined && source.type === 'Literal' && source.value === GHERKIN_PACKAGE

    return {
      Program(node: ESTree.Program) {
        if (outsideApplications && namedIntegration) reportOnce(node)
      },
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (!outsideApplications || namedIntegration || !testFile) return
        if (!isTypeOnly(node) && node.source.value === GHERKIN_PACKAGE) reportOnce(node)
      },
      ImportExpression(node: ESTree.ImportExpression) {
        if (!outsideApplications || namedIntegration || !testFile) return
        if (isRuntimeGherkinImport(node.source)) reportOnce(node)
      },
      ExportNamedDeclaration(node: ESTree.ExportNamedDeclaration) {
        if (!outsideApplications || namedIntegration || !testFile || node.exportKind === 'type') return
        if (isRuntimeGherkinImport(node.source)) reportOnce(node)
      },
      ExportAllDeclaration(node: ESTree.ExportAllDeclaration) {
        if (!outsideApplications || namedIntegration || !testFile || node.exportKind === 'type') return
        if (isRuntimeGherkinImport(node.source)) reportOnce(node)
      },
    }
  },
})
