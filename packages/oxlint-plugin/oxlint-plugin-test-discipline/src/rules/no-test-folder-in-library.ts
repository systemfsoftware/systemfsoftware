import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { applicationScopeOf, reportConfigurationError } from './applications.js'
import { EXPECTED, FIX, meta } from './no-test-folder-in-library.config.js'
import { TEST_FOLDER_DIRS } from './path.config.js'
import { basenameOf, directoriesOf } from './path.js'

export type MessageIds = 'testFolderInLibrary' | 'configurationError'

export const noTestFolderInLibrary = defineRule({
  meta,
  create(context: Context) {
    const scope = applicationScopeOf(context)
    if (scope === undefined) return reportConfigurationError(context)
    const filename = context.filename
    if (scope.contains(filename)) return {}
    const folder = directoriesOf(filename).find((segment) => TEST_FOLDER_DIRS.has(segment))
    if (folder === undefined) return {}
    const name = basenameOf(filename)
    return {
      Program(node: ESTree.Program) {
        context.report({
          node,
          messageId: 'testFolderInLibrary',
          data: {
            name,
            folder,
            expected: EXPECTED,
            applications: scope.label,
            fix: FIX,
          },
        })
      },
    }
  },
})
