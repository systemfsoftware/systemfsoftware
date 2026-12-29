import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import { isPropertyFile, lanesOf } from './lane.js'
import {
  type Detail,
  meta,
  notAPropertyDetail,
  Options,
  propertyTestLocationDetail,
  SCHEMA_TEST_DETAIL,
  testFileInSrcDetail,
} from './no-test-file-in-src.config.js'
import {
  NESTED_TEST_DIR,
  PROPERTY_SUFFIX,
  SCHEMA_LAWS_BASENAME,
  SCHEMA_SUFFIX,
  WORKFLOW_TEST_BASENAME,
} from './path.config.js'
import { basenameOf, isInConfiguredTestDir, isTestFile, isUnderSrc } from './path.js'

export type MessageIds = 'testFileInSrc' | 'schemaTestInSrc' | 'propertyTestOutsideTestsDir'

const report = (
  context: Context,
  messageId: MessageIds,
  basename: string,
  detail: Detail,
): { Program(node: ESTree.Program): void } => ({
  Program(node: ESTree.Program) {
    context.report({ node, messageId, data: { name: basename, ...detail } })
  },
})

export const noTestFileInSrc = defineRule({
  meta,
  create(context: Context) {
    const sanctionedDirs = Option.match(S.decodeUnknownOption(Options)(context.options[0] ?? {}), {
      onNone: () => [NESTED_TEST_DIR] as const,
      onSome: (options) => options.sanctionedDirs,
    })
    const basename = basenameOf(context.filename)
    if (!isUnderSrc(context.filename)) return {}
    if (!isTestFile(basename)) return {}
    if (basename === SCHEMA_LAWS_BASENAME) return {}
    const dir = sanctionedDirs[0]
    const isSchemaTest = basename.endsWith(SCHEMA_SUFFIX)
    const isPropertyTest = basename.endsWith(PROPERTY_SUFFIX)
    const colocated = isInConfiguredTestDir(context.filename, sanctionedDirs)
    if (isSchemaTest) return report(context, 'schemaTestInSrc', basename, SCHEMA_TEST_DETAIL)
    if (!isPropertyTest) {
      if (colocated) return {}
      return report(context, 'testFileInSrc', basename, testFileInSrcDetail(dir))
    }
    if (WORKFLOW_TEST_BASENAME.test(basename) && colocated) {
      return {
        Program(node: ESTree.Program) {
          // A sanctioned name earns its place only when the file is a property test.
          if (isPropertyFile(lanesOf(context))) return
          context.report({ node, messageId: 'testFileInSrc', data: { name: basename, ...notAPropertyDetail(dir) } })
        },
      }
    }
    return report(context, 'propertyTestOutsideTestsDir', basename, propertyTestLocationDetail(dir))
  },
})
