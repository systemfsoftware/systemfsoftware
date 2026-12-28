import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { isTypeOnly } from './lane.js'
import { GHERKIN_PACKAGE, INTEGRATION_TEST_BASENAME, meta, Options } from './no-integration-test-in-library.config.js'
import { basenameOf, isTestFile } from './path.js'

export type MessageIds = 'integrationTestInLibrary' | 'configurationError'

const normalizedFolder = (folder: string): string => {
  const normalized = folder.replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '')
  return normalized.endsWith('/') ? normalized : `${normalized}/`
}

const isUnderApplication = (filename: string, applications: readonly string[]): boolean => {
  const path = `/${filename.replace(/\\/g, '/').replace(/^\/+/, '')}`
  return applications.some((folder) => path.includes(`/${normalizedFolder(folder)}`))
}

export const noIntegrationTestInLibrary = defineRule({
  meta,
  create(context: Context) {
    const decoded = S.decodeUnknownOption(Options)(context.options[0] ?? {})
    const applications = Option.match(decoded, {
      onNone: () => undefined,
      onSome: (options) => options.applications,
    })
    if (applications === undefined) {
      return {
        Program(node: ESTree.Program) {
          context.report({ node, messageId: 'configurationError' })
        },
      }
    }

    const filename = context.filename
    const name = basenameOf(filename)
    const outsideApplications = !isUnderApplication(filename, applications)
    const namedIntegration = INTEGRATION_TEST_BASENAME.test(name)
    const testFile = isTestFile(name)
    const applicationsLabel = applications.length === 0 ? 'none' : applications.join(', ')
    let reported = false

    const reportOnce = (node: ESTree.Node): void => {
      if (reported) return
      reported = true
      context.report({
        node,
        messageId: 'integrationTestInLibrary',
        data: { name, applications: applicationsLabel },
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
