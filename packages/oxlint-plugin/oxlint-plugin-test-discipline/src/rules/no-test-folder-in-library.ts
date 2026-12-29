import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { relative, resolve, sep } from 'node:path'
import { applicationScopeOf, reportConfigurationError } from './applications.js'
import { EXPECTED, FIX, meta } from './no-test-folder-in-library.config.js'
import { TEST_DIR, TEST_FOLDER_DIRS } from './path.config.js'
import { basenameOf } from './path.js'

export type MessageIds = 'testFolderInLibrary' | 'configurationError'

const relativeDirectoriesOf = (filename: string, cwd: string): readonly string[] => {
  const path = relative(cwd, resolve(cwd, filename))
  return path.split(sep).join('/').split('/').slice(0, -1)
}

const testFolderIn = (directories: readonly string[]): string | undefined => {
  let sawSrc = false
  for (const segment of directories) {
    if (segment === 'src') {
      sawSrc = true
      continue
    }
    if (segment === TEST_DIR && sawSrc) continue
    if (TEST_FOLDER_DIRS.has(segment)) return segment
  }
  return undefined
}

export const noTestFolderInLibrary = defineRule({
  meta,
  create(context: Context) {
    const scope = applicationScopeOf(context)
    if (scope === undefined) return reportConfigurationError(context)
    const filename = context.filename
    if (scope.contains(filename)) return {}
    const folder = testFolderIn(relativeDirectoriesOf(filename, context.cwd))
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
