import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Option, Schema as S } from 'effect'
import type { Lanes } from './lane.js'
import { isPropertyFile, lanesOf } from './lane.js'
import {
  type Detail,
  laneTestInSrcDetail,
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
import {
  basenameOf,
  hasLaneWordBeforeTest,
  isInConfiguredTestDir,
  isPlainUnitTestBasename,
  isTestFile,
  isUnderSrc,
} from './path.js'

export type MessageIds = 'testFileInSrc' | 'laneTestInSrc' | 'schemaTestInSrc' | 'propertyTestOutsideTestsDir'

interface Verdict {
  readonly messageId: MessageIds
  readonly detail: Detail
}

interface FileState {
  readonly basename: string
  readonly lanes: Lanes
  readonly colocated: boolean
  readonly dir: string
}

const NON_UNIT_LANES = ['behaviour', 'conformance', 'differential', 'trace'] as const

const selectsNonUnitLane = (lanes: Lanes): boolean => NON_UNIT_LANES.some((lane) => lanes.has(lane))

const sanctionedDirsOf = (context: Context): readonly string[] =>
  Option.match(S.decodeUnknownOption(Options)(context.options[0] ?? {}), {
    onNone: () => [NESTED_TEST_DIR] as const,
    onSome: (options) => options.sanctionedDirs,
  })

const isScopedTest = (filename: string, basename: string): boolean => isUnderSrc(filename) && isTestFile(basename)

const firstSanctionedDir = (dirs: readonly string[]): string => dirs[0] ?? NESTED_TEST_DIR

const isJudgedFile = (filename: string, basename: string): boolean =>
  isScopedTest(filename, basename) && basename !== SCHEMA_LAWS_BASENAME

const isLaneTest = (input: FileState): boolean =>
  hasLaneWordBeforeTest(input.basename) || selectsNonUnitLane(input.lanes)

const laneVerdictOf = (input: FileState): Verdict | undefined =>
  isLaneTest(input) ? { messageId: 'laneTestInSrc', detail: laneTestInSrcDetail(input.dir) } : undefined

const schemaVerdictOf = (input: FileState): Verdict | undefined =>
  input.basename.endsWith(SCHEMA_SUFFIX)
    ? { messageId: 'schemaTestInSrc', detail: SCHEMA_TEST_DETAIL }
    : undefined

const isSanctionedPropertyName = (input: FileState): boolean =>
  WORKFLOW_TEST_BASENAME.test(input.basename) && input.colocated

const propertyContentVerdictOf = (input: FileState): Verdict | undefined =>
  isPropertyFile(input.lanes) ? undefined : { messageId: 'testFileInSrc', detail: notAPropertyDetail(input.dir) }

const propertyVerdictOf = (input: FileState): Verdict | undefined =>
  isSanctionedPropertyName(input)
    ? propertyContentVerdictOf(input)
    : { messageId: 'propertyTestOutsideTestsDir', detail: propertyTestLocationDetail(input.dir) }

const isAllowedPlainUnit = (input: FileState): boolean => input.colocated && isPlainUnitTestBasename(input.basename)

const unitVerdictOf = (input: FileState): Verdict | undefined =>
  isAllowedPlainUnit(input) ? undefined : { messageId: 'testFileInSrc', detail: testFileInSrcDetail(input.dir) }

const nonLaneVerdictOf = (input: FileState): Verdict | undefined =>
  input.basename.endsWith(PROPERTY_SUFFIX) ? propertyVerdictOf(input) : unitVerdictOf(input)

const afterSchemaVerdictOf = (input: FileState): Verdict | undefined => {
  const schema = schemaVerdictOf(input)
  if (schema !== undefined) return schema
  return nonLaneVerdictOf(input)
}

const verdictOf = (input: FileState): Verdict | undefined => {
  const lane = laneVerdictOf(input)
  if (lane !== undefined) return lane
  return afterSchemaVerdictOf(input)
}

export const noTestFileInSrc = defineRule({
  meta,
  create(context: Context) {
    const basename = basenameOf(context.filename)
    if (!isJudgedFile(context.filename, basename)) return {}
    const sanctionedDirs = sanctionedDirsOf(context)
    const baseState = {
      basename,
      colocated: isInConfiguredTestDir(context.filename, sanctionedDirs),
      dir: firstSanctionedDir(sanctionedDirs),
    }
    return {
      Program(node: ESTree.Program) {
        const verdict = verdictOf({ ...baseState, lanes: lanesOf(context) })
        if (verdict === undefined) return
        context.report({
          node,
          messageId: verdict.messageId,
          data: { name: basename, ...verdict.detail },
        })
      },
    }
  },
})
