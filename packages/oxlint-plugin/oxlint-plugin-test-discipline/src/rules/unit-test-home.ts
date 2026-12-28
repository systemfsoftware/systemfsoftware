import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { isUnderSrc } from './path.js'
import { meta } from './unit-test-home.config.js'

export type MessageIds = 'outsideTestsFolder'

const TEST_FILE = /\/([^/]+\.test\.tsx?)$/u

export const unitTestHome = defineRule({
  meta,
  create(context: Context) {
    const name = TEST_FILE.exec(context.filename)?.[1]
    if (name === undefined || !isUnderSrc(context.filename) || context.filename.includes('/__tests__/')) return {}
    return {
      Program(node: ESTree.Program) {
        context.report({ node, messageId: 'outsideTestsFolder', data: { name } })
      },
    }
  },
})
