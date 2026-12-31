import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isPropertyFile, lanesOf } from './lane.js'
import {
  type Detail,
  meta,
  notAPropertyDetail,
  optionsOf,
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

const violationOf = (basename: string, isPropertyTest: boolean, dir: string): readonly [MessageIds, Detail] =>
  basename.endsWith(SCHEMA_SUFFIX)
    ? ['schemaTestInSrc', SCHEMA_TEST_DETAIL]
    : isPropertyTest
    ? ['propertyTestOutsideTestsDir', propertyTestLocationDetail(dir)]
    : ['testFileInSrc', testFileInSrcDetail(dir)]

export const noTestFileInSrc = defineRule({
  meta,
  create(context: Context) {
    const { sanctionedDirs } = optionsOf(context.options[0])
    const basename = basenameOf(context.filename)
    if (!isUnderSrc(context.filename)) return {}
    if (!isTestFile(basename)) return {}
    if (basename === SCHEMA_LAWS_BASENAME) return {}
    const isPropertyTest = basename.endsWith(PROPERTY_SUFFIX)
    const isSchemaTest = basename.endsWith(SCHEMA_SUFFIX)
    const colocated = isInConfiguredTestDir(context.filename, sanctionedDirs)
    const sanctionedName = !isSchemaTest && WORKFLOW_TEST_BASENAME.test(basename) && colocated
    const dir = sanctionedDirs[0] ?? NESTED_TEST_DIR
    const [messageId, detail] = sanctionedName
      ? ['testFileInSrc', notAPropertyDetail(dir)] as const
      : violationOf(basename, isPropertyTest, dir)
    return {
      Program(node: ESTree.Program) {
        // A sanctioned name earns its place only when the file is a property test.
        if (sanctionedName && isPropertyFile(lanesOf(context))) return
        context.report({
          node,
          messageId,
          data: { name: basename, ...detail },
        })
      },
    }
  },
})
